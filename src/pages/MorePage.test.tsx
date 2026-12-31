import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MorePage } from './MorePage'
import { addDays, todayISO } from '@/lib/dates'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchMembers: vi.fn(), fetchInviteCode: vi.fn(), fetchProfiles: vi.fn(), fetchMeasurements: vi.fn(), fetchDailyActivity: vi.fn(), fetchDiets: vi.fn(), renameHousehold: vi.fn(), fetchShoppingMargin: vi.fn(), setShoppingMargin: vi.fn(), refreshMembership: vi.fn(), signOut: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: (table: string) => ({ select: () => ({ eq: () => Promise.resolve({ count: ({ foods: 148, dishes: 36, own_options: 5 } as Record<string, number>)[table] ?? 0, error: null }) }) }) } }))
vi.mock('@/lib/targetPeriods', async (original) => ({ ...(await original<object>()), fetchTargetPeriods: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/diets', async (original) => ({ ...(await original<object>()), fetchDiets: mocks.fetchDiets }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/activity', async (original) => ({ ...(await original<object>()), fetchDailyActivity: mocks.fetchDailyActivity }))
vi.mock('@/lib/household', async (original) => ({ ...(await original<object>()), fetchMembers: mocks.fetchMembers, fetchInviteCode: mocks.fetchInviteCode, renameHousehold: mocks.renameHousehold, fetchShoppingMargin: mocks.fetchShoppingMargin, setShoppingMargin: mocks.setShoppingMargin }))
vi.mock('@/lib/profiles', async (original) => ({ ...(await original<object>()), fetchProfiles: mocks.fetchProfiles, fetchMeasurements: mocks.fetchMeasurements }))

const MEMBERS = [{ userId: 'u1', role: 'admin', displayName: 'Daniel', color: 'p1' }, { userId: 'u2', role: 'viewer', displayName: 'Pareja', color: 'p2' }] as const
const profile = (userId: string, nextReviewOn?: string) => ({ userId, sex: 'male', birthDate: '1990-05-10', heightCm: 178, activityLevel: 'light', useHealthActivity: false, goal: 'lose_fat', goalAdjustmentPct: -20, proteinGPerKg: 2, proteinMinGPerKg: 1.6, fatGPerKg: 0.8, lunchSharePct: 55, shakeEnabled: false, shakeMeal: 'snack', shakeFoodId: null, shakeReplacesMeal: false, nextReviewOn })
const measurement = (userId: string, measuredOn: string, weightKg: number, id = measuredOn) => ({ id, userId, measuredOn, source: 'tanita', weightKg, bodyFatPct: 20, muscleMassKg: null, boneMassKg: null, waterPct: null, visceralFat: null, deviceBmrKcal: null, waistCm: null, hipCm: null, chestCm: null, bicepsRightCm: null, bicepsLeftCm: null, quadRightCm: null, quadLeftCm: null, gluteCm: null, notes: null })
function setup(role: 'admin' | 'viewer' = 'admin') {
  mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: role === 'admin' ? 'u1' : 'u2', email: 'yo@casa.test' } }, membership: { householdId: 'h1', householdName: 'Casa de Daniel', role, displayName: 'x' }, refreshMembership: mocks.refreshMembership, signOut: mocks.signOut })
  render(<MemoryRouter><MorePage /></MemoryRouter>)
}
async function openSettings() { await userEvent.click(screen.getByText('Ajustes')) }

describe('MorePage', () => {
  afterEach(() => vi.useRealTimers())

  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchMembers.mockResolvedValue({ data: MEMBERS, error: null }); mocks.fetchInviteCode.mockResolvedValue({ data: 'ABCD1234', error: null }); mocks.fetchDiets.mockResolvedValue({ data: [{ id: 'd1', startsOn: '2026-12-01', rotationWeeks: 1, firstMeal: 'breakfast', weekShifts: [], name: 'Plan' }, { id: 'd2', startsOn: '2027-01-05', rotationWeeks: 1, firstMeal: 'breakfast', weekShifts: [], name: 'Siguiente' }], error: null })
    mocks.fetchProfiles.mockResolvedValue({ data: [profile('u1'), profile('u2')], error: null }); mocks.fetchMeasurements.mockResolvedValue({ data: [measurement('u1', '2026-12-17', 80), measurement('u2', '2026-12-17', 65)], error: null })
    mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null }); mocks.fetchShoppingMargin.mockResolvedValue({ data: 5, error: null })
  })

  it('muestra peso, tendencia y enlace a Progreso de quien mira', async () => {
    setup()
    const link = await screen.findByRole('link', { name: 'Progreso de Daniel' })
    expect(link).toHaveAttribute('href', '/mas/progreso?persona=u1')
    expect(link).toHaveTextContent('80 kg de tendencia')
        expect(link).toHaveTextContent('Faltan pesajes recientes')
  })

  it('enlaza al perfil y objetivo de quien se ve', async () => {
    setup()
    expect(await screen.findByRole('link', { name: 'Perfil de Daniel' })).toHaveAttribute('href', '/mas/perfil/u1')
  })

  it('de quien no comparte su progreso solo quedan el aviso y el perfil (#339)', async () => {
    mocks.fetchMembers.mockResolvedValue({ data: [MEMBERS[0], { ...MEMBERS[1], sharesProgress: false }], error: null })
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Pareja' }))

    expect(screen.getByText('No comparte su progreso en casa.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Progreso de Pareja' })).not.toBeInTheDocument()
    expect(screen.queryByText(/65 kg/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Perfil de Pareja' })).toHaveAttribute('href', '/mas/perfil/u2')
  })

  it('el selector cambia el resumen a la otra persona', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Pareja' }))
    expect(screen.getByRole('link', { name: 'Progreso de Pareja' })).toHaveAttribute('href', '/mas/progreso?persona=u2')
    expect(screen.getByRole('link', { name: 'Progreso de Pareja' })).toHaveTextContent('65 kg')
  })

  it.each([
    ['a la baja', 82, 80, /−\d+(,\d)? kg\/sem en 14 días/],
    ['al alza', 78, 80, /\+\d+(,\d)? kg\/sem en 14 días/],
    ['plano', 80, 80, /0 kg\/sem en 14 días/],
  ])('enseña el ritmo %s de los últimos 14 días', async (_direction, older, newer, rate) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 19, 12) })
    const offsets = [-13, -10, -7, -4, -2, 0]
    const samples = offsets.map((offset, index) => measurement('u1', addDays(todayISO(), offset), older + (newer - older) * index / (offsets.length - 1)))
    mocks.fetchMeasurements.mockResolvedValue({ data: samples, error: null })
    setup()
    expect(await screen.findByRole('link', { name: 'Progreso de Daniel' })).toHaveTextContent(rate)
  })

  it('sin medidas muestra un estado vacío y ofrece apuntar el peso si puede editar', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: [], error: null })
    setup()
    expect(await screen.findByText('Aún no hay peso')).toBeInTheDocument()
    expect(screen.getByText('Con la primera medida calculamos el objetivo diario y empezamos a ver la tendencia.')).toBeInTheDocument()
    expect(screen.getByText('Próxima revisión:').parentElement).toHaveTextContent('sin fecha')
    expect(screen.getByRole('link', { name: 'Apuntar el primer peso' })).toHaveAttribute('href', '/mas/progreso?persona=u1&pesar=1')
  })

  it('muestra próxima revisión y días restantes', async () => {
    // Solo se falsea la fecha: «en 7 días» no puede depender del día en que corra el test.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 18, 12) })
    mocks.fetchProfiles.mockResolvedValue({ data: [profile('u1', '2026-12-25')], error: null })
    setup()
    expect(await screen.findByRole('link', { name: 'Progreso de Daniel' })).toHaveTextContent('Próxima revisión: vie 25 dic')
    expect(screen.getByText('en 7 días')).toBeInTheDocument()
  })

  it('muestra el botón de peso solo cuando falta el pesaje de hoy y se puede editar', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: [measurement('u1', todayISO(), 80)], error: null })
    setup()
    await screen.findByRole('link', { name: 'Progreso de Daniel' })
    expect(screen.queryByRole('link', { name: 'Apuntar peso de hoy' })).not.toBeInTheDocument()
  })

  it('el viewer no puede apuntar peso de otra persona', async () => {
    setup('viewer')
    await screen.findByRole('link', { name: 'Progreso de Pareja' })
    await userEvent.click(screen.getByRole('button', { name: 'Daniel' }))
    expect(screen.queryByRole('link', { name: 'Apuntar peso de hoy' })).not.toBeInTheDocument()
  })

  it('oculta el código hasta abrir Ajustes y luego lo muestra', async () => {
    setup()
    await screen.findByText('Cocina')
    expect(screen.queryByText('ABCD-1234')).not.toBeInTheDocument()
    await openSettings()
    expect(await screen.findByText('ABCD-1234')).toBeInTheDocument()
  })

  it('viewer no ve código ni Cambiar nombre tras abrir Ajustes', async () => {
    setup('viewer')
    await openSettings()
    await screen.findByText('Solo Daniel cambia el nombre y la invitación.')
    expect(screen.queryByText('Código para invitar')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cambiar nombre' })).not.toBeInTheDocument()
    expect(mocks.fetchInviteCode).not.toHaveBeenCalled()
  })

  it('Cerrar sesión llama signOut desde Ajustes', async () => {
    setup()
    await openSettings()
    await userEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }))
    expect(mocks.signOut).toHaveBeenCalled()
  })

  it('renombra la casa y refresca dentro de Ajustes', async () => {
    mocks.renameHousehold.mockResolvedValue({ data: 'Nuevo', error: null })
    setup(); await openSettings()
    await userEvent.click(await screen.findByRole('button', { name: 'Cambiar nombre de la casa' }))
    const input = screen.getByLabelText('Nombre de la casa')
    await userEvent.clear(input); await userEvent.type(input, 'Nuevo'); await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(mocks.renameHousehold).toHaveBeenCalledWith('h1', 'Nuevo'); expect(mocks.refreshMembership).toHaveBeenCalled()
  })

  it('guarda el margen de compra dentro de Ajustes', async () => {
    mocks.setShoppingMargin.mockResolvedValue({ data: 12, error: null })
    setup(); await openSettings()
    await userEvent.click(screen.getByText('Margen de compra', { exact: true }))
    const field = await screen.findByLabelText(/Comprar un poco más de lo justo/)
    await waitFor(() => expect(field).toHaveValue('5'))
    await userEvent.clear(field); await userEvent.type(field, '12'); await userEvent.click(screen.getByRole('button', { name: 'Guardar margen' }))
    expect(mocks.setShoppingMargin).toHaveBeenCalledWith('h1', 12)
    expect(await screen.findByText('Margen guardado: 12 %.')).toBeInTheDocument()
  })

  it('muestra navegación de Cocina', async () => {
    setup()
    expect(await screen.findByRole('link', { name: 'Dietas' })).toHaveAttribute('href', '/mas/dietas')
    expect(screen.getByRole('link', { name: 'Alimentos' })).toHaveAttribute('href', '/mas/alimentos')
    expect(screen.getByRole('link', { name: 'Platos' })).toHaveAttribute('href', '/mas/platos')
    expect(screen.getByRole('link', { name: 'Opciones propias' })).toHaveAttribute('href', '/mas/opciones-propias')
    expect(screen.getByRole('link', { name: 'Dietas' })).toHaveTextContent('vigente hasta')
    expect(screen.getByRole('link', { name: 'Alimentos' })).toHaveTextContent('148')
    expect(screen.getByRole('link', { name: 'Platos' })).toHaveTextContent('36')
    expect(screen.getByRole('link', { name: 'Opciones propias' })).toHaveTextContent('5')
  })

  it('muestra Cocina sin dieta vigente', async () => {
    mocks.fetchDiets.mockResolvedValue({ data: [], error: null })
    setup()
    expect(await screen.findByRole('link', { name: 'Dietas' })).not.toHaveTextContent('vigente hasta')
  })

  it('muestra el subtítulo de Ajustes y el selector junto al título', async () => {
    setup()
    expect(await screen.findByText('Casa, avisos, salud y sesión')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Ver resumen de' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Más' })).toBeInTheDocument()
  })

  it('recorta el nombre largo en el selector y en el resumen', async () => {
    const longName = 'María Auxiliadora Fernández-Villaverde'
    mocks.fetchMembers.mockResolvedValue({ data: [{ ...MEMBERS[0] }, { ...MEMBERS[1], displayName: longName }], error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: [measurement('u2', '2026-12-17', 65)], error: null })
    setup('viewer')
    const selector = await screen.findByRole('group', { name: 'Ver resumen de' })
    expect(selector.querySelectorAll('button')).toHaveLength(2)
    const summaryLink = screen.getByRole('link', { name: `Progreso de ${longName}` })
    expect(summaryLink.querySelector('p[title]')).toHaveClass('truncate')
    expect(summaryLink.querySelector('p[title]')).toHaveAttribute('title', longName)
  })
})

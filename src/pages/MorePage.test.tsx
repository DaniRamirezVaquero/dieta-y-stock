import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MorePage } from './MorePage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchMembers: vi.fn(),
  fetchInviteCode: vi.fn(),
  fetchProfiles: vi.fn(),
  fetchMeasurements: vi.fn(),
  fetchDailyActivity: vi.fn(),
  renameHousehold: vi.fn(),
  fetchShoppingMargin: vi.fn(),
  setShoppingMargin: vi.fn(),
  refreshMembership: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/targetPeriods', async (original) => ({
  ...(await original<object>()),
  fetchTargetPeriods: async () => ({ data: [], error: null }),
}))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/activity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/activity')>()),
  fetchDailyActivity: mocks.fetchDailyActivity,
}))
vi.mock('@/lib/household', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/household')>()),
  fetchMembers: mocks.fetchMembers,
  fetchInviteCode: mocks.fetchInviteCode,
  renameHousehold: mocks.renameHousehold,
  fetchShoppingMargin: mocks.fetchShoppingMargin,
  setShoppingMargin: mocks.setShoppingMargin,
}))

vi.mock('@/lib/profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/profiles')>()),
  fetchProfiles: mocks.fetchProfiles,
  fetchMeasurements: mocks.fetchMeasurements,
}))

const MEMBERS = [
  { userId: 'u1', role: 'admin', displayName: 'Daniel', color: 'p1' },
  { userId: 'u2', role: 'viewer', displayName: 'Pareja', color: 'p2' },
]

function setup(role: 'admin' | 'viewer') {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: role === 'admin' ? 'u1' : 'u2', email: 'yo@casa.test' } },
    membership: { householdId: 'h1', householdName: 'Casa de Daniel', role, displayName: 'x' },
    refreshMembership: mocks.refreshMembership,
    signOut: mocks.signOut,
  })
  render(
    <MemoryRouter>
      <MorePage />
    </MemoryRouter>,
  )
}

describe('MorePage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchMembers.mockResolvedValue({ data: MEMBERS, error: null })
    mocks.fetchInviteCode.mockResolvedValue({ data: 'ABCD1234', error: null })
    mocks.fetchProfiles.mockResolvedValue({ data: [], error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: [], error: null })
    mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null })
    mocks.fetchShoppingMargin.mockResolvedValue({ data: 5, error: null })
  })

  it.each(['admin', 'viewer'] as const)('%s ve y guarda el margen de la compra', async (role) => {
    mocks.setShoppingMargin.mockResolvedValue({ data: 12, error: null })
    setup(role)

    const field = await screen.findByLabelText(/% de más sobre lo que depende/)
    await waitFor(() => expect(field).toHaveValue('5'))
    await userEvent.clear(field)
    await userEvent.type(field, '12')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar margen' }))

    expect(mocks.setShoppingMargin).toHaveBeenCalledWith('h1', 12)
    expect(await screen.findByText('Margen guardado: 12 %.')).toBeInTheDocument()
  })

  it('enseña el error si no se puede guardar el margen', async () => {
    mocks.setShoppingMargin.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar el margen. Inténtalo de nuevo.' } })
    setup('viewer')

    await userEvent.click(await screen.findByRole('button', { name: 'Guardar margen' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar el margen')
  })

  it('el admin ve miembros, roles, código y la opción de renombrar', async () => {
    setup('admin')

    expect(await screen.findByText('Administra')).toBeInTheDocument()
    expect(screen.getByText('(tú)')).toBeInTheDocument()
    expect(screen.getByText('Administra')).toBeInTheDocument()
    expect(screen.getByText('Miembro')).toBeInTheDocument()
    expect(await screen.findByText('ABCD-1234')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cambiar nombre' })).toBeInTheDocument()
  })

  it('el viewer no ve el código ni la edición, y sabe quién administra', async () => {
    setup('viewer')

    expect(await screen.findByText('Solo Daniel cambia los ajustes de la casa.')).toBeInTheDocument()
    expect(mocks.fetchInviteCode).not.toHaveBeenCalled()
    expect(screen.queryByText('Código para invitar')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cambiar nombre' })).not.toBeInTheDocument()
  })

  it('copia el código y lo avisa', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    setup('admin')

    await userEvent.click(await screen.findByRole('button', { name: 'Copiar código' }))

    expect(writeText).toHaveBeenCalledWith('ABCD1234')
    expect(await screen.findByRole('status')).toHaveTextContent('Copiado')
  })

  it('sin portapapeles pide mantener pulsado', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    setup('admin')

    await userEvent.click(await screen.findByRole('button', { name: 'Copiar código' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Mantén pulsado para copiar')
  })

  it('si el portapapeles rechaza la copia, pide mantener pulsado', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    setup('admin')

    await userEvent.click(await screen.findByRole('button', { name: 'Copiar código' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Mantén pulsado para copiar')
  })

  it('avisa si no se pueden cargar los miembros', async () => {
    mocks.fetchMembers.mockResolvedValue({ data: null, error: { message: 'red' } })
    setup('viewer')

    expect(await screen.findByText(/No hemos podido cargar quién vive en la casa/)).toBeInTheDocument()
  })

  it('bloquea Guardar mientras se renombra', async () => {
    let resolveRename: (value: unknown) => void = () => {}
    mocks.renameHousehold.mockReturnValue(new Promise((resolve) => (resolveRename = resolve)))
    setup('admin')

    await userEvent.click(await screen.findByRole('button', { name: 'Cambiar nombre' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled()
    resolveRename({ data: 'Casa de Daniel', error: null })
    expect(await screen.findByRole('button', { name: 'Cambiar nombre' })).toBeInTheDocument()
  })

  it('comparte el código si el navegador puede', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    setup('admin')

    await userEvent.click(await screen.findByRole('button', { name: 'Compartir código' }))

    expect(share).toHaveBeenCalledWith({ text: expect.stringContaining('ABCD-1234') })
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
  })

  it('cancelar el renombrado vuelve al botón', async () => {
    setup('admin')

    await userEvent.click(await screen.findByRole('button', { name: 'Cambiar nombre' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByRole('button', { name: 'Cambiar nombre' })).toBeInTheDocument()
    expect(mocks.renameHousehold).not.toHaveBeenCalled()
  })

  it('renombra la casa y refresca', async () => {
    mocks.renameHousehold.mockResolvedValue({ data: 'Nuevo', error: null })
    setup('admin')

    await userEvent.click(await screen.findByRole('button', { name: 'Cambiar nombre' }))
    const input = screen.getByLabelText('Nombre de la casa')
    await userEvent.clear(input)
    await userEvent.type(input, 'Nuevo')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.renameHousehold).toHaveBeenCalledWith('h1', 'Nuevo')
    expect(mocks.refreshMembership).toHaveBeenCalled()
  })

  it('muestra el error al renombrar', async () => {
    mocks.renameHousehold.mockResolvedValue({ data: null, error: { message: 'Solo quien administra la casa puede cambiar esto.' } })
    setup('admin')

    await userEvent.click(await screen.findByRole('button', { name: 'Cambiar nombre' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Solo quien administra')
  })

  it('muestra el objetivo de uno y la falta de perfil del otro, lado a lado', async () => {
    mocks.fetchProfiles.mockResolvedValue({
      data: [
        {
          userId: 'u1',
          sex: 'male',
          birthDate: '1990-05-10',
          heightCm: 178,
          activityLevel: 'light',
          goal: 'lose_fat',
          goalAdjustmentPct: -20,
          proteinGPerKg: 2,
          fatGPerKg: 0.8,
        },
      ],
      error: null,
    })
    mocks.fetchMeasurements.mockResolvedValue({
      data: [{ id: 'm1', userId: 'u1', measuredOn: '2026-10-24', source: 'tanita', weightKg: 80, bodyFatPct: 20 }],
      error: null,
    })
    setup('viewer')

    const daniel = await screen.findByRole('link', { name: /Daniel/ })
    expect(daniel).toHaveAttribute('href', '/mas/perfil/u1')
    expect(daniel).toHaveTextContent('1.928')
    expect(screen.getByRole('link', { name: /Pareja/ })).toHaveTextContent('Falta el perfil')
  })

  it('avisa si no se pueden cargar los objetivos', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: null, error: { message: 'red' } })
    setup('viewer')

    expect(await screen.findByText('No hemos podido cargar los objetivos.')).toBeInTheDocument()
  })

  it('sale de la sesión', async () => {
    setup('viewer')

    expect(await screen.findByText('Has entrado como yo@casa.test.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(mocks.signOut).toHaveBeenCalled()
  })

  it.each(['admin', 'viewer'] as const)('%s ve el enlace a su Progreso', async (role) => {
    setup(role)

    expect(await screen.findByRole('link', { name: 'Progreso' })).toHaveAttribute('href', expect.stringMatching(/^\/mas\/progreso\?persona=/))
  })

  it.each(['admin', 'viewer'] as const)('%s ve los enlaces de Cocina', async (role) => {
    setup(role)

    expect(await screen.findByRole('link', { name: 'Alimentos' })).toHaveAttribute('href', '/mas/alimentos')
    expect(screen.getByRole('link', { name: 'Platos' })).toHaveAttribute('href', '/mas/platos')
    expect(screen.getByRole('link', { name: 'Opciones propias' })).toHaveAttribute('href', '/mas/opciones-propias')
    expect(screen.getByRole('link', { name: 'Dietas' })).toHaveAttribute('href', '/mas/dietas')
  })

  it.each(['admin', 'viewer'] as const)('%s ve la fila «Avisos» dentro de «Sesión», encima del correo', async (role) => {
    setup(role)

    expect(await screen.findByRole('heading', { name: 'Sesión' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Tú' })).not.toBeInTheDocument()
    const notices = screen.getByRole('link', { name: 'Avisos' })
    expect(notices.compareDocumentPosition(screen.getByText(/Has entrado como/))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.getByRole('link', { name: 'Avisos' })).toHaveAttribute('href', '/mas/avisos')
  })
})

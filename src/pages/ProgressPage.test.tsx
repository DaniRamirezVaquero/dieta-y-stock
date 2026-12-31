import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays, todayISO } from '@/lib/dates'
import type { Measurement } from '@/lib/profiles'
import { ProgressPage } from './ProgressPage'
import { MeasureDetailPage } from './progress/MeasureDetailPage'

const mocks = vi.hoisted(() => ({
  loadFoodRange: vi.fn(),
  fetchProgressReviews: vi.fn(),
  useAuth: vi.fn(),
  fetchMembers: vi.fn(),
  fetchProfiles: vi.fn(),
  fetchMeasurements: vi.fn(),
  fetchDailyActivity: vi.fn(),
  saveMeasurement: vi.fn(),
  deleteMeasurement: vi.fn(),
  fetchPhotos: vi.fn(),
  signedUrls: vi.fn(),
}))

vi.mock('@/lib/progressReviews', async (original) => ({
  ...(await original<object>()),
  fetchProgressReviews: mocks.fetchProgressReviews,
}))
vi.mock('@/lib/foodProgressData', () => ({ loadFoodRange: mocks.loadFoodRange }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/progressPhotosData', async (original) => ({
  ...(await original<object>()),
  fetchPhotos: mocks.fetchPhotos,
  signedUrls: mocks.signedUrls,
}))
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
}))
vi.mock('@/lib/profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/profiles')>()),
  fetchProfiles: mocks.fetchProfiles,
  fetchMeasurements: mocks.fetchMeasurements,
  saveMeasurement: mocks.saveMeasurement,
  deleteMeasurement: mocks.deleteMeasurement,
}))

const MEMBERS = [
  { userId: 'u1', role: 'admin', displayName: 'Daniel', color: 'p1' },
  { userId: 'u2', role: 'viewer', displayName: 'Ana', color: 'p2' },
]

const PROFILE = {
  userId: 'u1',
  sex: 'male',
  birthDate: '1990-05-10',
  heightCm: 178,
  activityLevel: 'light',
  useHealthActivity: false,
  goal: 'lose_fat',
  goalAdjustmentPct: -20,
  proteinGPerKg: 2,
  proteinMinGPerKg: 1.6,
  fatGPerKg: 0.8,
  lunchSharePct: 55,
  shakeEnabled: false,
  shakeMeal: 'snack',
  shakeFoodId: null,
  shakeReplacesMeal: false,
  nextReviewOn: null,
}

const TODAY = todayISO()
const measure = (daysAgo: number, over: Partial<Measurement> = {}): Measurement => ({
  id: `m${daysAgo}-${over.source ?? 'renpho'}`,
  userId: 'u1',
  measuredOn: addDays(TODAY, -daysAgo),
  source: 'renpho',
  weightKg: 80,
  bodyFatPct: null,
  muscleMassKg: null,
  boneMassKg: null,
  waterPct: null,
  visceralFat: null,
  deviceBmrKcal: null,
  waistCm: null,
  hipCm: null,
  chestCm: null,
  bicepsRightCm: null,
  bicepsLeftCm: null,
  quadRightCm: null,
  quadLeftCm: null,
  gluteCm: null,
  notes: null,
  ...over,
})
// Pesajes diarios de hace 40 días a hoy, bajando 0,07 kg al día (unos 0,5 kg a la semana).
const DAILY = Array.from({ length: 41 }, (_, daysAgo) => measure(daysAgo, { weightKg: 80 - 0.07 * (40 - daysAgo) }))
const TANITA = [
  measure(14, { id: 't1', source: 'tanita', bodyFatPct: 17.6, muscleMassKg: 61, waistCm: 85 }),
  measure(0, { id: 't2', source: 'tanita', bodyFatPct: 17.2, muscleMassKg: 61.2, waistCm: 84.1, weightKg: 77.4 }),
]

function setup(viewer: 'u1' | 'u2', route = '/mas/progreso') {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: viewer } },
    membership: { householdId: 'h1', householdName: 'Casa', role: viewer === 'u1' ? 'admin' : 'viewer', displayName: 'x' },
  })
  const router = createMemoryRouter(
    [
      { path: '/mas', element: <p>Pantalla Más</p> },
      { path: '/mas/progreso', element: <ProgressPage /> },
      { path: '/mas/progreso/:metric', element: <MeasureDetailPage /> },
    ],
    { initialEntries: [route] },
  )
  render(<RouterProvider router={router} />)
}

const sorted = (list: Measurement[]) => [...list].sort((a, b) => b.measuredOn.localeCompare(a.measuredOn))

describe('ProgressPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchMembers.mockResolvedValue({ data: MEMBERS, error: null })
    mocks.fetchProfiles.mockResolvedValue({ data: [PROFILE], error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: sorted(DAILY), error: null })
    mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null })
    mocks.fetchPhotos.mockResolvedValue({ data: [], error: null })
    mocks.signedUrls.mockResolvedValue(new Map())
    mocks.loadFoodRange.mockResolvedValue({ data: { views: [], confirmations: [] }, error: null })
    mocks.fetchProgressReviews.mockResolvedValue({ data: [], error: null })
  })

  it('el día que toca, una sola tarjeta «Revisión» con las dos partes', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, nextReviewOn: TODAY }], error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: [measure(30)], error: null })
    setup('u1')

    const card = await screen.findByRole('region', { name: 'Revisión' })
    expect(card).toHaveAttribute('data-ring')
    expect(within(card).getByRole('link', { name: 'Apuntar medidas' })).toHaveAttribute('href', '/mas/progreso/revision?persona=u1')
    expect(within(card).getByRole('link', { name: /Cómo ha ido/ })).toHaveAttribute('href', '/mas/progreso/como-ha-ido')
    expect(within(card).getByRole('button', { name: 'Cambiar fecha' })).toBeInTheDocument()
  })

  it('con una corrección aceptada la explica donde lleva «Ver por qué», también a quien solo mira', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, kcalCorrection: -50, kcalCorrectionOn: TODAY, kcalProposalOn: TODAY }], error: null })
    setup('u2', '/mas/progreso?persona=u1')

    expect(await screen.findByText('Corrección de −50 kcal en el objetivo')).toBeInTheDocument()
    expect(screen.getByText(/Salió de comparar lo comido con cómo cambiaba el peso\./)).toBeInTheDocument()
    expect(screen.queryByText('Propuesta de kcal aparcada')).not.toBeInTheDocument()
  })

  it('en la pantalla de la otra persona no hay «Cómo ha ido», tampoco para el admin', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, userId: 'u2' }], error: null })
    setup('u1', '/mas/progreso?persona=u2')

    const card = await screen.findByRole('region', { name: 'Revisión' })
    expect(within(card).queryByText('Cómo ha ido')).not.toBeInTheDocument()
    expect(within(card).queryByRole('link')).not.toBeInTheDocument()
    expect(mocks.fetchProgressReviews).not.toHaveBeenCalled()
  })

  it('con ritmo fiable enseña el veredicto, el peso de tendencia y su ritmo', async () => {
    setup('u1')

    expect(await screen.findByRole('heading', { name: 'Vas al ritmo de tu objetivo' })).toBeInTheDocument()
    expect(screen.getByText(/kg de tendencia/)).toBeInTheDocument()
    expect(screen.getByText(/^−0,4\d kg\/sem$/)).toBeInTheDocument()
    expect(screen.getByText(/El peso de un día varía hasta 1–1,5 kg/)).toBeInTheDocument()
    expect(screen.queryByText(/antes de la regla/)).not.toBeInTheDocument()
  })

  it('sin 14 días de historia dice cuántos lleva y no pinta la línea de tendencia', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: sorted([measure(0), measure(2), measure(5), measure(9)]), error: null })
    setup('u1')

    expect(await screen.findByRole('heading', { name: 'Aún faltan datos para ver el ritmo' })).toBeInTheDocument()
    expect(screen.getByText(/Llevas 10 días desde el primer pesaje/)).toBeInTheDocument()
    expect(screen.getByText('La línea sale con más datos')).toBeInTheDocument()
  })

  it('en una mujer añade la nota de la regla', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, userId: 'u2', sex: 'female' }], error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: [measure(0, { userId: 'u2' })], error: null })
    setup('u1', '/mas/progreso?persona=u2')

    expect(await screen.findByText('Puede subir ~0,5 kg antes de la regla.')).toBeInTheDocument()
    expect(mocks.fetchMeasurements).toHaveBeenCalledWith('h1', 'u2')
  })

  it('«Comida» abre la pestaña de lo comido y conserva a la persona; «Peso» vuelve', async () => {
    mocks.loadFoodRange.mockResolvedValue({ data: { views: [], confirmations: [] }, error: null })
    setup('u1', '/mas/progreso?persona=u2')

    await userEvent.click(await screen.findByRole('button', { name: 'Comida' }))

    expect(await screen.findByText(/Aún no hay días completos/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Medidas' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Peso' }))
    expect(await screen.findByRole('heading', { name: 'Medidas' })).toBeInTheDocument()
    expect(mocks.fetchMeasurements).toHaveBeenLastCalledWith('h1', 'u2')
  })

  it('con ?vista=comida abre directamente la pestaña de comida', async () => {
    mocks.loadFoodRange.mockResolvedValue({ data: { views: [], confirmations: [] }, error: null })
    setup('u1', '/mas/progreso?vista=comida')

    expect(await screen.findByText(/Aún no hay días completos/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Comida' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('cambia de persona con el selector', async () => {
    setup('u1')

    await userEvent.click(await screen.findByRole('button', { name: 'Ana' }))

    expect(mocks.fetchMeasurements).toHaveBeenLastCalledWith('h1', 'u2')
  })

  it('agrupa las medidas por fuente y cada tarjeta lleva a su detalle', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: sorted([...DAILY, ...TANITA.map((item) => ({ ...item, measuredOn: item.measuredOn }))]), error: null })
    setup('u1')

    const tanita = await screen.findByRole('region', { name: /Tanita/ })
    expect(within(tanita).getByText('2 revisiones')).toBeInTheDocument()
    const fat = within(tanita).getByRole('link', { name: /% graso/ })
    expect(fat).toHaveAttribute('href', '/mas/progreso/grasa?persona=u1')
    expect(within(fat).getByText('≈ −0,4 pt')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: /Báscula de casa/ })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: /Perímetros/ })).toBeInTheDocument()
  })

  it('sin perímetros lo dice', async () => {
    setup('u1')

    expect(await screen.findByText(/Aún no hay perímetros/)).toBeInTheDocument()
  })

  it('«Apuntar peso de hoy» guarda un pesaje a mano con coma decimal', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: sorted(DAILY.slice(1)), error: null })
    mocks.saveMeasurement.mockResolvedValue({ data: measure(0, { id: 'new', source: 'manual', weightKg: 77.2 }), error: null })
    setup('u1')

    await userEvent.click(await screen.findByRole('button', { name: 'Apuntar peso de hoy' }))
    await userEvent.type(screen.getByLabelText('Peso de hoy (kg)'), '77,2')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveMeasurement).toHaveBeenCalledWith(
      'h1',
      'u1',
      expect.objectContaining({ weightKg: 77.2, source: 'manual', measuredOn: TODAY }),
      TODAY,
      undefined,
    )
    expect(screen.queryByLabelText('Peso de hoy (kg)')).not.toBeInTheDocument()
  })

  it('si hoy ya hay un pesaje propio, lo cambia en vez de duplicarlo', async () => {
    mocks.saveMeasurement.mockResolvedValue({ data: measure(0, { weightKg: 76.9 }), error: null })
    setup('u1')

    await userEvent.click(await screen.findByRole('button', { name: 'Corregir peso de hoy' }))
    expect(screen.queryByRole('button', { name: 'Apuntar peso de hoy' })).not.toBeInTheDocument()
    const field = screen.getByLabelText('Peso de hoy (kg)')
    expect(field).toHaveAccessibleDescription(/Hoy ya hay una medida de RENPHO \(.+ kg\)\. Guardar cambia solo su peso\./)
    await userEvent.clear(field)
    await userEvent.type(field, '76,9')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveMeasurement).toHaveBeenCalledWith('h1', 'u1', expect.objectContaining({ weightKg: 76.9, source: 'renpho' }), TODAY, `m0-renpho`)
  })

  it('si el peso de hoy es de Health Connect, avisa de que lo sustituye', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: [measure(0, { source: 'health_connect', weightKg: 77.4 })], error: null })
    setup('u1')

    await userEvent.click(await screen.findByRole('button', { name: 'Corregir peso de hoy' }))

    expect(screen.getByLabelText('Peso de hoy (kg)')).toHaveAccessibleDescription(
      'Hoy ya llegó un peso de Health Connect (77,4 kg). El que guardes lo sustituye.',
    )
  })

  it('quien mira a otra persona (sin ser admin) no puede apuntar ni editar', async () => {
    setup('u2', '/mas/progreso?persona=u1')

    await screen.findByRole('heading', { name: 'Progreso' })
    expect(await screen.findByText('Solo Daniel puede cambiar sus datos.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apuntar peso de hoy' })).not.toBeInTheDocument()
  })

  it('el historial de medidas se despliega, da de alta una medida y borra con dos toques', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: [TANITA[1]], error: null })
    mocks.saveMeasurement.mockResolvedValue({ data: { ...TANITA[1], id: 'n1', measuredOn: addDays(TODAY, -1), weightKg: 82.4 }, error: null })
    mocks.deleteMeasurement.mockResolvedValue({ data: 't2', error: null })
    setup('u1')

    await userEvent.click(await screen.findByRole('button', { name: 'Historial de medidas' }))
    await userEvent.click(screen.getByRole('button', { name: '+ Nueva medida' }))
    await userEvent.type(screen.getByLabelText('Peso (kg)'), '82,4')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar medida' }))
    expect(mocks.saveMeasurement).toHaveBeenCalledWith('h1', 'u1', expect.objectContaining({ weightKg: 82.4 }), TODAY, undefined)

    await userEvent.click((await screen.findAllByRole('button', { name: /Editar la medida del/ }))[0])
    await userEvent.click(screen.getByRole('button', { name: 'Borrar' }))
    expect(mocks.deleteMeasurement).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Pulsa otra vez para borrar' }))
    expect(mocks.deleteMeasurement).toHaveBeenCalled()
  })

  it('el error al guardar se borra en cuanto se cambia un campo', async () => {
    mocks.saveMeasurement.mockResolvedValue({ data: null, error: { message: 'Ya hay una medida ese día. Edítala en el histórico.' } })
    setup('u1')

    await userEvent.click(await screen.findByRole('button', { name: 'Historial de medidas' }))
    await userEvent.click(screen.getByRole('button', { name: '+ Nueva medida' }))
    await userEvent.type(screen.getByLabelText('Peso (kg)'), '80')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar medida' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay una medida ese día.')

    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: addDays(TODAY, 1) } })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('la nueva medida marca la última báscula usada, no un peso apuntado a mano después', async () => {
    const data = [measure(7, { id: 's1', source: 'renpho' }), measure(0, { id: 'w1', source: 'manual' })]
    mocks.fetchMeasurements.mockResolvedValue({ data: sorted(data), error: null })
    setup('u1')

    await userEvent.click(await screen.findByRole('button', { name: 'Historial de medidas' }))
    await userEvent.click(screen.getByRole('button', { name: '+ Nueva medida' }))

    expect(screen.getByRole('button', { name: 'RENPHO' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('las notas de una medida se leen en el historial sin abrirla', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: [measure(0, { notes: 'Dato atípico: comida salada' })], error: null })
    setup('u1')

    await userEvent.click(await screen.findByRole('button', { name: 'Historial de medidas' }))

    expect(screen.getByRole('button', { name: /Editar la medida del/ })).toHaveAccessibleDescription('Dato atípico: comida salada')
  })

  it('redirige a Más si la persona no es del hogar', async () => {
    setup('u1', '/mas/progreso?persona=desconocido')

    expect(await screen.findByText('Pantalla Más')).toBeInTheDocument()
  })

  it('avisa si no se puede cargar', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: null, error: { message: 'red' } })
    setup('u1')

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar el progreso.')
  })
})

// #339: la otra persona no comparte su progreso.
const PRIVATE = [MEMBERS[0], { ...MEMBERS[1], sharesProgress: false }]

describe('MeasureDetailPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchProgressReviews.mockResolvedValue({ data: [], error: null })
    mocks.fetchPhotos.mockResolvedValue({ data: [], error: null })
    mocks.signedUrls.mockResolvedValue(new Map())
    mocks.fetchMembers.mockResolvedValue({ data: MEMBERS, error: null })
    mocks.fetchProfiles.mockResolvedValue({ data: [PROFILE], error: null })
    mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null })
    mocks.fetchMeasurements.mockResolvedValue({
      data: sorted([
        measure(60, { id: 't0', source: 'tanita', waistCm: 87 }),
        measure(30, { id: 't1', source: 'tanita', waistCm: 85 }),
        measure(0, { id: 't2', source: 'tanita', waistCm: 84.1 }),
      ]),
      error: null,
    })
  })

  it('enseña la gráfica, compara con la anterior y la primera, y lista el historial', async () => {
    setup('u1', '/mas/progreso/cintura?persona=u1')

    expect(await screen.findByRole('img', { name: /Cintura de Daniel/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cintura' })).toBeInTheDocument()
    // Anterior: 85 → 84,1 queda dentro del ruido (< 2 cm).
    expect(screen.getAllByText('≈ −0,9 cm').length).toBeGreaterThan(0)
    await userEvent.click(screen.getByRole('button', { name: 'Primera' }))
    expect(screen.getAllByText('−2,9 cm').length).toBeGreaterThan(0)
    const history = screen.getByRole('heading', { name: 'Historial' }).nextElementSibling as HTMLElement
    expect(within(history).getAllByRole('listitem')).toHaveLength(3)
  })

  it('«Otra fecha» elige entre las fechas medidas', async () => {
    setup('u1', '/mas/progreso/cintura?persona=u1')

    await userEvent.click(await screen.findByRole('button', { name: 'Otra fecha' }))

    expect(screen.getByLabelText('Fecha')).toBeInTheDocument()
  })

  it('sin medidas solo lo dice: ni periodo, ni comparación, ni historial', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: [], error: null })
    setup('u1', '/mas/progreso/cintura?persona=u1')

    expect(await screen.findByText('Aún no hay medidas.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Comparar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Historial' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '3 meses' })).not.toBeInTheDocument()
  })

  it('con una sola medida no ofrece comparar, enseña su nota y la anuncia en singular', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: [measure(0, { waistCm: 84, notes: 'Tras la cena' })], error: null })
    setup('u1', '/mas/progreso/cintura?persona=u1')

    expect(await screen.findByRole('img', { name: /Cintura de Daniel: 1 medida,/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Comparar' })).not.toBeInTheDocument()
    expect(screen.getByText('Tras la cena')).toBeInTheDocument()
  })

  it('una medida desconocida vuelve a Progreso', async () => {
    setup('u1', '/mas/progreso/loquesea?persona=u1')

    expect(await screen.findByRole('heading', { name: /Faltan pesajes recientes/ })).toBeInTheDocument()
  })

  describe('revisión y fotos (fase 43 C)', () => {
    it('sin fecha enseña las dos partes y abre el asistente', async () => {
      mocks.fetchMeasurements.mockResolvedValue({ data: [measure(30, { id: 't1', source: 'tanita' })], error: null })
      setup('u1')

      expect(await screen.findByText('Aún sin fecha')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /^Medidas/ })).toHaveAttribute('href', '/mas/progreso/revision?persona=u1')
    })

    it('con fecha enseña cuánto falta', async () => {
      mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, nextReviewOn: addDays(TODAY, 11) }], error: null })
      mocks.fetchMeasurements.mockResolvedValue({ data: [measure(30, { id: 't1', source: 'tanita' })], error: null })
      setup('u1')

      expect(await screen.findByText(/Próxima: .* · en 11 días/)).toBeInTheDocument()
    })

    it('las fotos son de quien las hizo: ni se piden ni se enseña «Fotos» en el perfil de otra persona', async () => {
      mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, userId: 'u2' }], error: null })
      setup('u1', '/mas/progreso?persona=u2')

      await screen.findByRole('heading', { name: 'Medidas' })
      expect(screen.queryByRole('button', { name: /Fotos/ })).not.toBeInTheDocument()
      expect(mocks.fetchPhotos).not.toHaveBeenCalled()
      // El admin puede mover la fecha, pero no empieza la revisión de otra persona.
      expect(await screen.findByRole('button', { name: 'Cambiar fecha' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /^Medidas/ })).not.toBeInTheDocument()
    })

    it('«Fotos» resume las que hay y enlaza a verlas y compararlas', async () => {
      mocks.fetchPhotos.mockResolvedValue({
        data: [
          { id: 'p1', userId: 'u1', takenOn: addDays(TODAY, -3), pose: 'front', storagePath: 'h1/u1/a/front.jpg', measurementId: null },
          { id: 'p2', userId: 'u1', takenOn: addDays(TODAY, -3), pose: 'side', storagePath: 'h1/u1/a/side.jpg', measurementId: null },
        ],
        error: null,
      })
      setup('u1')

      const fold = await screen.findByRole('button', { name: /Fotos/ })
      await waitFor(() => expect(fold).toHaveAccessibleDescription('2 fotos en 1 revisión'))
      await userEvent.click(fold)
      expect(await screen.findByRole('link', { name: 'Ver y comparar' })).toHaveAttribute('href', '/mas/progreso/fotos')
    })

    it('bíceps y cuádriceps enseñan derecho e izquierdo y su diferencia', async () => {
      mocks.fetchMeasurements.mockResolvedValue({
        data: sorted([...DAILY, measure(0, { id: 'g1', source: 'tanita', bicepsRightCm: 37.1, bicepsLeftCm: 36.4 })]),
        error: null,
      })
      setup('u1')

      const biceps = await screen.findByRole('link', { name: /Bíceps/ })
      expect(biceps).toHaveTextContent('D 37,1')
      expect(biceps).toHaveTextContent('I 36,4')
      expect(biceps).toHaveTextContent('dif. 0,7 cm')
    })
  })
})

describe('Progreso sin compartir (#339)', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchMembers.mockResolvedValue({ data: PRIVATE, error: null })
    mocks.fetchProfiles.mockResolvedValue({ data: [PROFILE], error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: sorted(DAILY), error: null })
    mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null })
    mocks.fetchPhotos.mockResolvedValue({ data: [], error: null })
    mocks.signedUrls.mockResolvedValue(new Map())
    mocks.loadFoodRange.mockResolvedValue({ data: { views: [], confirmations: [] }, error: null })
    mocks.fetchProgressReviews.mockResolvedValue({ data: [], error: null })
  })

  it.each([
    ['Progreso', '/mas/progreso?persona=u2'],
    ['el detalle de una medida', '/mas/progreso/peso?persona=u2'],
  ])('el enlace directo a %s ajeno lleva al propio, sin selector', async (_screen, route) => {
    setup('u1', route)

    // Los pesajes son de u1: el peso de tendencia solo sale en lo propio.
    expect(await screen.findByRole('button', { name: 'Comida' })).toBeInTheDocument()
    expect(mocks.fetchMeasurements).toHaveBeenLastCalledWith('h1', 'u1')
    expect(screen.queryByRole('button', { name: 'Ana' })).not.toBeInTheDocument()
  })

  it('quien no comparte sí ve lo suyo y lo de quien comparte', async () => {
    setup('u2', '/mas/progreso?persona=u2')

    expect(await screen.findByRole('button', { name: 'Ana' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Daniel' })).toBeInTheDocument()
  })
})

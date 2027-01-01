import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DANIEL_PROFILE, LAURA_PROFILE, dayData, PROTEIN_SHORT_PROFILES } from '@/test/dayData'
import { FOODS, makeFood } from '@/test/dayFixtures'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { DEFAULT_NOTIFICATION_SETTINGS } from '@/lib/notifications'
import type { PendingMeal } from '@/lib/pendingMeals'
import { PendingPage } from './PendingPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDayData: vi.fn(),
  fetchPendingMeals: vi.fn(),
  fetchMissingShopping: vi.fn(),
  fetchMealNeeds: vi.fn(),
  fetchNotificationSettings: vi.fn(),
  fetchMealTimes: vi.fn(),
  moveStock: vi.fn(),
  setStockQuantity: vi.fn(),
  fetchStockScraps: vi.fn(),
  keepStockScraps: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))
vi.mock('@/lib/mealNeedsSync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealNeedsSync')>()),
  fetchMealNeeds: mocks.fetchMealNeeds,
}))
vi.mock('@/lib/notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications')>()),
  fetchNotificationSettings: mocks.fetchNotificationSettings,
}))
vi.mock('@/lib/profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/profiles')>()),
  fetchMealTimes: mocks.fetchMealTimes,
}))
vi.mock('@/lib/stock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/stock')>()),
  moveStock: mocks.moveStock,
  setStockQuantity: mocks.setStockQuantity,
}))
vi.mock('@/lib/stockScraps', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/stockScraps')>()),
  fetchStockScraps: mocks.fetchStockScraps,
  keepStockScraps: mocks.keepStockScraps,
}))
vi.mock('@/lib/missingShopping', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/missingShopping')>()),
  fetchMissingShopping: mocks.fetchMissingShopping,
}))
vi.mock('@/lib/pendingMeals', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pendingMeals')>()),
  fetchPendingMeals: mocks.fetchPendingMeals,
}))

const frozen = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  foodId: FOODS.salmon.id,
  dishId: null,
  location: 'freezer' as const,
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity: 400,
  ...extra,
})
// Con este objetivo los platos cubren los macros: el día no trae avisos de la dieta.
// Sin avisos de la dieta: con el tope de redistribución hace falta una comida fuerte para que nada quede sin cubrir.
const calm = { goalAdjustmentPct: -25, lunchSharePct: 60 }
const calmDay = (extra: Parameters<typeof dayData>[0] = {}) =>
  dayData({ profiles: [{ ...DANIEL_PROFILE, ...calm }, { ...LAURA_PROFILE, ...calm }], ...extra })
const withStock = (...stock: ReturnType<typeof frozen>[]) =>
  mocks.fetchDayData.mockResolvedValue({ data: calmDay({ stock }), error: null })
const BOTH = ['u1', 'u2']
const pending: PendingMeal[] = [
  { date: '2026-11-02', meal: 'lunch', userIds: BOTH },
  { date: '2026-11-02', meal: 'dinner', userIds: BOTH },
  { date: '2026-11-01', meal: 'lunch', userIds: BOTH },
  { date: '2026-10-31', meal: 'lunch', userIds: BOTH },
  { date: '2026-10-30', meal: 'lunch', userIds: BOTH },
]
const needs = [{ date: '2026-11-03', meal: 'lunch', foodIds: [FOODS.salmon.id], dishIds: [], dinerIds: ['u1'], foodGrams: {} }]

function StateProbe() {
  return <div data-testid="nav-state">{JSON.stringify(useLocation().state)}</div>
}

function setup(state?: { notice: string }, search = '') {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/pendientes', search, state }]}>
      <StateProbe />
      <PendingPage />
    </MemoryRouter>,
  )
}

describe('PendingPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 3, 9, 0))
    mocks.useAuth.mockReturnValue({
      status: 'signedIn',
      session: { user: { id: 'u1' } },
      membership: { householdId: 'h1', householdName: 'Casa', role: 'admin', displayName: 'x' },
    })
    mocks.fetchDayData.mockResolvedValue({ data: calmDay(), error: null })
    mocks.fetchPendingMeals.mockResolvedValue({ data: [], error: null })
    mocks.fetchMissingShopping.mockResolvedValue({ data: { today: [], tomorrow: [] }, error: null })
    mocks.fetchMealNeeds.mockResolvedValue({ data: [], error: null })
    mocks.fetchNotificationSettings.mockResolvedValue({ data: DEFAULT_NOTIFICATION_SETTINGS, error: null })
    mocks.moveStock.mockResolvedValue({ data: null, error: null })
    mocks.setStockQuantity.mockResolvedValue({ data: null, error: null })
    mocks.fetchStockScraps.mockResolvedValue({ data: [], error: null })
    mocks.keepStockScraps.mockResolvedValue({ data: null, error: null })
    mocks.fetchMealTimes.mockResolvedValue({ data: DEFAULT_MEAL_TIMES, error: null })
  })
  afterEach(() => vi.useRealTimers())

  it('enseña «Descongelar» y «Por confirmar» con la lista completa, la más reciente primero', async () => {
    mocks.fetchMealNeeds.mockResolvedValue({ data: needs, error: null })
    mocks.fetchPendingMeals.mockResolvedValue({ data: pending, error: null })
    withStock(frozen('s1'))
    setup()

    expect(await screen.findByRole('heading', { level: 1, name: 'Pendientes' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 2, name: 'Descongelar' }, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByText('Para hoy').closest('div[class*="bg-card"]')).toHaveTextContent('Salmónalmuerzo de hoy')
    expect(await screen.findByRole('heading', { level: 2, name: 'Por confirmar' })).toBeInTheDocument()
    const days = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    expect(days).toEqual(['Ayer', 'Domingo 1 nov', 'Sábado 31 oct', 'Viernes 30 oct'])
    const yesterday = screen.getByRole('heading', { level: 3, name: 'Ayer' }).parentElement as HTMLElement
    const rows = within(yesterday).getAllByRole('link')
    expect(rows.map((link) => link.textContent)).toEqual(['Cena de ayer', 'Almuerzo de ayer'])
    expect(rows[0]).toHaveAttribute('href', '/?dia=2026-11-02&comida=dinner')
    expect(rows[1]).toHaveAttribute('href', '/?dia=2026-11-02&comida=lunch')
    expect(rows[0]).toHaveClass('min-h-12', 'focus-visible:outline-ring')
    expect(rows[0]).not.toHaveClass('underline')
    expect(rows[0].querySelector('.lucide-chevron-right')).not.toBeNull()
    expect(screen.queryByText(/Ver las/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Hoy' })).toHaveAttribute('href', '/')
    expect(screen.queryByText('Todo al día')).not.toBeInTheDocument()
  })

  describe('«Mi día · Casa»', () => {
    // Daniel ya confirmó la cena de ayer: solo la tiene pendiente Laura.
    const split: PendingMeal[] = [
      { date: '2026-11-02', meal: 'lunch', userIds: ['u1', 'u2'] },
      { date: '2026-11-02', meal: 'dinner', userIds: ['u2'] },
    ]
    const asLaura = () =>
      mocks.useAuth.mockReturnValue({
        status: 'signedIn',
        session: { user: { id: 'u2' } },
        membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' },
      })
    const rows = async () => {
      const heading = await screen.findByRole('heading', { level: 3, name: 'Ayer' })
      return within(heading.parentElement as HTMLElement).getAllByRole('link')
    }

    beforeEach(() => mocks.fetchPendingMeals.mockResolvedValue({ data: split, error: null }))

    it('abre en «Mi día» y lista solo lo de quien mira', async () => {
      setup()

      expect((await rows()).map((link) => link.textContent)).toEqual(['Almuerzo de ayer'])
      expect(screen.getByRole('button', { name: 'Mi día' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.queryByText(/Faltan?$/)).not.toBeInTheDocument()
    })

    it('la otra persona ve en su móvil sus dos comidas', async () => {
      asLaura()
      setup()

      expect((await rows()).map((link) => link.textContent)).toEqual(['Cena de ayer', 'Almuerzo de ayer'])
    })

    it('quien no tiene nada pendiente ve «Todo al día» aunque a la otra persona le falte', async () => {
      mocks.fetchPendingMeals.mockResolvedValue({ data: split.slice(1), error: null })
      setup()

      expect(await screen.findByText('Todo al día')).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Por confirmar' })).not.toBeInTheDocument()
    })

    it('«Casa» enseña las de los dos con quién falta y conserva la vista en los enlaces', async () => {
      const user = userEvent.setup()
      setup()
      await user.click(await screen.findByRole('button', { name: 'Casa' }))

      const [dinner, lunch] = await rows()
      expect(dinner).toHaveTextContent('FaltaLaura')
      expect(lunch).toHaveTextContent('FaltanDanielyLaura')
      expect(lunch).toHaveAttribute('href', '/?dia=2026-11-02&comida=lunch&vista=casa')
      expect(screen.getByRole('link', { name: 'Hoy' })).toHaveAttribute('href', '/?vista=casa')
      expect(screen.getByRole('link', { name: 'Apuntar varios días' })).toHaveAttribute(
        'href',
        '/pendientes/varios-dias?vista=casa',
      )
    })

    it('con ?vista=casa abre en «Casa» y el aviso de vuelta no la pierde', async () => {
      mocks.fetchPendingMeals.mockResolvedValue({ data: [], error: null })
      setup({ notice: '3 comidas marcadas como fuera.' }, '?vista=casa')

      expect(await screen.findByText('No tenéis nada que descongelar, comprar ni confirmar.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Casa' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('sin nada mío pero con otras cosas en pantalla, «Por confirmar» lo dice en vez de desaparecer', async () => {
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles: PROTEIN_SHORT_PROFILES }), error: null })
      mocks.fetchPendingMeals.mockResolvedValue({ data: split.slice(1), error: null })
      setup()

      expect(await screen.findByText('No te falta ninguna comida por confirmar.')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 2, name: 'Por confirmar' })).toBeInTheDocument()
      expect(screen.queryByText('Todo al día')).not.toBeInTheDocument()
    })

    it('con una sola persona en la casa no hay selector', async () => {
      mocks.fetchDayData.mockResolvedValue({
        data: calmDay({ members: [{ userId: 'u1', role: 'admin', displayName: 'Daniel', color: 'p1' }] }),
        error: null,
      })
      setup()

      await screen.findByRole('heading', { level: 2, name: 'Por confirmar' })
      expect(screen.queryByRole('button', { name: 'Mi día' })).not.toBeInTheDocument()
    })
  })

  it('la tarjeta «¿Varios días sin apuntar?» sale siempre, también con «Todo al día»', async () => {
    setup()

    expect(await screen.findByText('Todo al día')).toBeInTheDocument()
    expect(screen.getByText('¿Varios días sin apuntar?')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Apuntar varios días' })
    expect(link).toHaveAttribute('href', '/pendientes/varios-dias?quien=yo')
  })

  it('anuncia el aviso con el que se vuelve de resolver varios días', async () => {
    setup({ notice: '38 comidas marcadas como fuera.' })

    expect(await screen.findByText('Todo al día')).toBeInTheDocument()
    expect(screen.getAllByRole('status').some((node) => node.textContent === '38 comidas marcadas como fuera.')).toBe(true)
  })

  it('el aviso se ve en pantalla (no solo para el lector) y se borra del historial', async () => {
    setup({ notice: '38 comidas marcadas como fuera.' })

    const notice = await screen.findByText('38 comidas marcadas como fuera.')
    expect(notice.closest('[role="status"]')).not.toHaveClass('sr-only')
    expect(notice.closest('[role="status"]')).toHaveClass('bg-secondary')
    expect(screen.getByTestId('nav-state')).toHaveTextContent('null')
  })

  it('sin aviso, la región de estado sigue montada pero oculta', async () => {
    setup()

    await screen.findByText('Todo al día')
    expect(screen.getAllByRole('status').some((node) => node.classList.contains('sr-only'))).toBe(true)
  })

  it('sin nada que descongelar, solo sale «Por confirmar»', async () => {
    mocks.fetchPendingMeals.mockResolvedValue({ data: pending.slice(0, 1), error: null })
    setup()

    await screen.findByRole('heading', { level: 2, name: 'Por confirmar' })
    expect(screen.queryByRole('heading', { name: 'Descongelar' })).not.toBeInTheDocument()
  })

  it.each([
    ['lo que falta comprar', mocks.fetchMissingShopping, { today: [], tomorrow: [] }, 'No se ha podido comprobar lo que falta comprar.'],
    ['el descongelado', mocks.fetchMealNeeds, [], 'No se ha podido comprobar qué hay que descongelar.'],
  ])('si no se puede comprobar %s, lo dice sin «Todo al día» y «Reintentar» lo vuelve a mirar', async (_, fetcher, data, message) => {
    fetcher.mockResolvedValue({ data: null, error: { message: 'sin red' } })
    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByText('Todo al día')).not.toBeInTheDocument()
    fetcher.mockResolvedValue({ data, error: null })
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Todo al día')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('sin nada pendiente muestra «Todo al día»', async () => {
    setup()

    expect(await screen.findByText('Todo al día')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Por confirmar' })).not.toBeInTheDocument()
  })

  it('con avisos de la dieta de hoy, salen después de «Descongelar» y «Por confirmar», que es lo que cambia con la vista', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [frozen('s1')], profiles: PROTEIN_SHORT_PROFILES }), error: null })
    mocks.fetchMealNeeds.mockResolvedValue({ data: needs, error: null })
    mocks.fetchPendingMeals.mockResolvedValue({ data: pending.slice(0, 1), error: null })
    setup()

    await screen.findByRole('heading', { level: 2, name: 'Descongelar' }, { timeout: 3000 })
    await screen.findByRole('heading', { level: 2, name: 'Por confirmar' })
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    expect(headings).toEqual(['Descongelar', 'Por confirmar', 'Avisos de la dieta'])
    const section = screen.getByRole('heading', { level: 2, name: 'Avisos de la dieta' }).closest('section') as HTMLElement
    // Contenido estático: en filas, sin regiones «status».
    expect(within(section).queryByRole('status')).not.toBeInTheDocument()
    expect(within(section).getAllByRole('listitem')[0]).toHaveTextContent(/^Te faltan \d+ g de proteína hoy/)
    expect(screen.queryByText('Todo al día')).not.toBeInTheDocument()
  })

  it('sin nada que descongelar ni confirmar pero con avisos, no sale «Todo al día»', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles: PROTEIN_SHORT_PROFILES }), error: null })
    setup()

    expect(await screen.findByRole('heading', { level: 2, name: 'Avisos de la dieta' })).toBeInTheDocument()
    await vi.waitFor(() => expect(mocks.fetchPendingMeals).toHaveBeenCalled())
    expect(screen.queryByText('Todo al día')).not.toBeInTheDocument()
  })

  it('el exceso de kcal que «Hoy» propone aligerar sale en «Avisos de la dieta», con enlace a «Hoy»', async () => {
    const logs = [{ userId: 'u1', status: 'free' as const, awaySize: null, macros: { kcal: 1600, protein: 90, carbs: 0, fat: 0 } }]
    mocks.fetchDayData.mockResolvedValue({
      data: calmDay({ confirmations: [{ date: '2026-11-03', meal: 'breakfast', missing: [], logs }] }),
      error: null,
    })
    setup()

    const link = await screen.findByRole('link', { name: /^Hoy vas a pasarte ~[\d.]+ kcal Puedes aligerarlo en Hoy$/ })
    expect(link).toHaveAttribute('href', '/')
    expect(screen.getByRole('heading', { level: 2, name: 'Avisos de la dieta' })).toBeInTheDocument()
    await vi.waitFor(() => expect(mocks.fetchPendingMeals).toHaveBeenCalled())
    expect(screen.queryByText('Todo al día')).not.toBeInTheDocument()
  })

  it('sin avisos no sale «Avisos de la dieta» y el vacío usa el texto nuevo', async () => {
    setup()

    expect(await screen.findByText('No tienes nada que descongelar, comprar ni confirmar.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Avisos de la dieta' })).not.toBeInTheDocument()
  })

  it('«Pasar a la nevera» mueve el envase y recarga el día', async () => {
    const user = userEvent.setup()
    mocks.fetchMealNeeds.mockResolvedValue({ data: needs, error: null })
    withStock(frozen('s1'))
    setup()
    await screen.findByText('Para hoy', undefined, { timeout: 3000 })
    const calls = mocks.fetchDayData.mock.calls.length
    withStock(frozen('s1', { location: 'fridge' }))

    await user.click(screen.getByRole('button', { name: /Pasar a la nevera/ }))

    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 's1', 'fridge')
    await vi.waitFor(() => expect(mocks.fetchDayData.mock.calls.length).toBeGreaterThan(calls))
    await vi.waitFor(() => expect(screen.queryByText('Para hoy')).not.toBeInTheDocument())
    expect(await screen.findByText('Todo al día')).toBeInTheDocument()
    expect(screen.getByText('En la nevera: Salmón.')).toBeInTheDocument()
  })

  it('«Deshacer» devuelve al congelador lo movido y la fila vuelve', async () => {
    const user = userEvent.setup()
    mocks.fetchMealNeeds.mockResolvedValue({ data: needs, error: null })
    withStock(frozen('s1'))
    setup()
    await screen.findByText('Para hoy', undefined, { timeout: 3000 })
    withStock(frozen('s1', { location: 'fridge' }))
    await user.click(screen.getByRole('button', { name: /Pasar a la nevera/ }))
    const undo = await screen.findByRole('button', { name: 'Deshacer' })

    withStock(frozen('s1'))
    await user.click(undo)

    await vi.waitFor(() => expect(mocks.moveStock).toHaveBeenLastCalledWith('h1', 's1', 'freezer'))
    expect(await screen.findByText('Salmón: vuelve al congelador.')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Pasar a la nevera: Salmón' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('el aviso de descongelar no es una región «status» y es una lista sin tinte de aviso', async () => {
    mocks.fetchMealNeeds.mockResolvedValue({ data: needs, error: null })
    withStock(frozen('s1'))
    setup()
    await screen.findByText('Para hoy', undefined, { timeout: 3000 })

    const block = screen.getByText('Para hoy').closest('div[class*="bg-card"]') as HTMLElement
    expect(block).not.toHaveAttribute('role')
    // Lista normal, sin tinte de aviso: un solo botón por fila.
    expect(block).not.toHaveClass('bg-warning-soft')
    expect(within(block).getAllByRole('button', { name: /Pasar a la nevera/ })).toHaveLength(1)
  })

  it('títulos sin repetir: «Descongelar» y, dentro, «Para hoy» y «Para mañana»', async () => {
    vi.setSystemTime(new Date(2026, 10, 3, 21, 30))
    mocks.fetchMealNeeds.mockResolvedValue({
      data: [...needs, { ...needs[0], date: '2026-11-04', foodIds: [FOODS.pollo.id] }],
      error: null,
    })
    withStock(frozen('s1'), frozen('s2', { foodId: FOODS.pollo.id }))
    setup()

    expect(await screen.findByText('Para mañana: sácalo esta noche', undefined, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByText('Saca del congelador')).not.toBeInTheDocument()
  })

  it('si mover falla, enseña el error y no recarga', async () => {
    const user = userEvent.setup()
    mocks.moveStock.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    mocks.fetchMealNeeds.mockResolvedValue({ data: needs, error: null })
    withStock(frozen('s1'))
    setup()
    await screen.findByText('Para hoy', undefined, { timeout: 3000 })
    const calls = mocks.fetchDayData.mock.calls.length

    await user.click(screen.getByRole('button', { name: /Pasar a la nevera/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido pasar a la nevera. Prueba otra vez.')
    expect(screen.queryByText('No se ha podido guardar.')).not.toBeInTheDocument()
    expect(mocks.fetchDayData.mock.calls.length).toBe(calls)
  })

  it('con varios envases ofrece elegir en el congelador', async () => {
    mocks.fetchMealNeeds.mockResolvedValue({ data: needs, error: null })
    withStock(frozen('s1'), frozen('s2'))
    setup()

    const link = await screen.findByRole('link', { name: 'Elegir en el congelador' }, { timeout: 3000 })
    expect(link).toHaveAttribute('href', '/stock?sitio=freezer')
    expect(screen.queryByRole('button', { name: /Pasar a la nevera/ })).not.toBeInTheDocument()
  })

  it('si no se puede cargar el día, enseña el error con «Reintentar»', async () => {
    const user = userEvent.setup()
    mocks.fetchDayData.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup()

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Todo al día')).toBeInTheDocument()
  })

  it('si fallan las comidas pendientes, lo dice y deja reintentar', async () => {
    const user = userEvent.setup()
    mocks.fetchPendingMeals.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar las comidas pendientes.')
    expect(screen.queryByText('Todo al día')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Todo al día')).toBeInTheDocument()
  })
  it('«Falta comprar» enseña el detalle de hoy y mañana y lleva a la lista de la compra', async () => {
    mocks.fetchMissingShopping.mockResolvedValue({
      data: {
        today: [{ name: 'Pechuga', meal: 'lunch', mode: 'weighed', haveGrams: 300, needGrams: 500 }],
        tomorrow: [{ name: 'Leche', meal: 'breakfast', mode: 'presence', haveGrams: 0, needGrams: null }],
      },
      error: null,
    })
    setup()

    expect(await screen.findByRole('heading', { level: 2, name: 'Falta comprar' })).toBeInTheDocument()
    expect(screen.getByText('falta pechuga (hay 300 g de 500 g)')).toBeInTheDocument()
    expect(screen.getByText('no hay leche')).toBeInTheDocument()
    expect(screen.getByText('Almuerzo')).toBeInTheDocument()
    expect(screen.getByText('Desayuno')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver la lista de la compra' })).toHaveAttribute(
      'href',
      '/compra?semana=2026-11-02&alcance=dieta',
    )
    expect(screen.queryByText('Todo al día')).not.toBeInTheDocument()
    expect(mocks.fetchMissingShopping).toHaveBeenCalledWith('h1', '2026-11-03', 'u1')
  })

  it('un domingo, si solo falta lo de mañana, la lista es la de la semana siguiente', async () => {
    vi.setSystemTime(new Date(2026, 11, 27, 19, 0))
    mocks.fetchMissingShopping.mockResolvedValue({
      data: {
        today: [],
        tomorrow: [{ name: 'Rosada', meal: 'lunch', mode: 'weighed', haveGrams: 0, needGrams: 400 }],
      },
      error: null,
    })
    setup()

    expect(await screen.findByText('no hay rosada')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver la lista de la compra' })).toHaveAttribute(
      'href',
      '/compra?semana=2026-12-28&alcance=dieta',
    )
  })

  describe('«Restos por revisar» (issue 420)', () => {
    // Un alimento que hoy no se come: lo que las comidas pendientes aún gastan no se pregunta.
    const ham = makeFood('f-jamon', 'Jamón cocido', 100, 20, 1, 2)
    beforeEach(() => {
      const base = calmDay()
      mocks.fetchDayData.mockResolvedValue({ data: { ...base, foods: [...base.foods, ham] }, error: null })
    })
    const scrap = (extra: Record<string, unknown> = {}) => ({
      itemId: 's9',
      foodId: ham.id,
      location: 'fridge' as const,
      quantity: 20,
      taken: 400,
      since: '2026-11-02T10:00:00Z',
      ...extra,
    })
    const withScraps = (...scraps: ReturnType<typeof scrap>[]) => mocks.fetchStockScraps.mockResolvedValue({ data: scraps, error: null })

    it('una fila por alimento y sitio, y sin «Todo al día»', async () => {
      withScraps(scrap(), scrap({ itemId: 's10', quantity: 5 }))
      setup()

      expect(await screen.findByRole('heading', { level: 2, name: 'Restos por revisar' })).toBeInTheDocument()
      expect(screen.getByText('Desde ayer')).toBeInTheDocument()
      expect(screen.getByText(/Quedan 25 g en 2 envases de la nevera\./)).toBeInTheDocument()
      expect(screen.queryByText('Todo al día')).not.toBeInTheDocument()
    })

    it('«Deshacer» devuelve la fila sin guardar nada', async () => {
      const user = userEvent.setup()
      withScraps(scrap())
      setup()

      await user.click(await screen.findByRole('button', { name: 'Ya no queda: Jamón cocido' }))
      expect(screen.getByText('Jamón cocido: ya no queda.')).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Restos por revisar' })).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Deshacer' }))
      expect(screen.getByRole('heading', { name: 'Restos por revisar' })).toBeInTheDocument()
      expect(mocks.setStockQuantity).not.toHaveBeenCalled()
    })

    it('al salir de la pantalla «Ya no queda» deja a 0 los envases', async () => {
      const user = userEvent.setup()
      withScraps(scrap())
      const view = render(
        <MemoryRouter>
          <PendingPage />
        </MemoryRouter>,
      )

      await user.click(await screen.findByRole('button', { name: 'Ya no queda: Jamón cocido' }))
      view.unmount()

      await vi.waitFor(() => expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 's9', 0, 'consume'))
    })

    it('si la cantidad ya no es la que se enseñó, no gasta nada', async () => {
      const user = userEvent.setup()
      withScraps(scrap())
      setup()
      await user.click(await screen.findByRole('button', { name: 'Ya no queda: Jamón cocido' }))
      withScraps(scrap({ quantity: 12 }))
      await user.click(screen.getByRole('button', { name: 'Deshacer' }))
      await user.click(screen.getByRole('button', { name: 'Sigue ahí: Jamón cocido' }))
      expect(screen.getByText('Jamón cocido: sigue ahí.')).toBeInTheDocument()
      expect(mocks.setStockQuantity).not.toHaveBeenCalled()
    })

    it('contestar otra guarda la anterior', async () => {
      const user = userEvent.setup()
      withScraps(scrap(), scrap({ itemId: 's10', location: 'freezer' }))
      setup()

      const buttons = await screen.findAllByRole('button', { name: 'Sigue ahí: Jamón cocido' })
      await user.click(buttons[0])
      await user.click(screen.getByRole('button', { name: 'Ya no queda: Jamón cocido' }))

      await vi.waitFor(() => expect(mocks.keepStockScraps).toHaveBeenCalledWith('h1', ['s9']))
    })

    it('la cantidad cambiada se dice y la fila vuelve con lo que hay', async () => {
      const user = userEvent.setup()
      withScraps(scrap(), scrap({ itemId: 's10', location: 'freezer' }))
      setup()

      await user.click((await screen.findAllByRole('button', { name: 'Ya no queda: Jamón cocido' }))[0])
      withScraps(scrap({ quantity: 12 }), scrap({ itemId: 's10', location: 'freezer' }))
      await user.click(screen.getByRole('button', { name: 'Sigue ahí: Jamón cocido' }))

      expect(await screen.findByText('Jamón cocido: la cantidad ha cambiado. Revísalo.')).toBeInTheDocument()
      expect(mocks.setStockQuantity).not.toHaveBeenCalled()
    })

    it('si no se pueden comprobar, lo dice sin «Todo al día»', async () => {
      mocks.fetchStockScraps.mockResolvedValue({ data: null, error: { message: 'x' } })
      setup()

      expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido comprobar los restos por revisar.')
      expect(screen.queryByText('Todo al día')).not.toBeInTheDocument()
    })
  })
})

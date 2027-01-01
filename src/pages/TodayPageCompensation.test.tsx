import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { proposeCompensation } from '@/lib/compensation'
import { saveCompensation } from '@/lib/compensationData'
import type { CompensationRecord } from '@/lib/compensationRecord'
import { buildDayView } from '@/lib/dayView'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { DEFAULT_NOTIFICATION_SETTINGS } from '@/lib/notifications'
import type { DayData } from '@/lib/today'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, makeFood } from '@/test/dayFixtures'
import { confirmMealPath } from '@/routes/paths'
import { TodayPage } from './TodayPage'
import { ConfirmMealPage } from './today/ConfirmMealPage'

const mocks = vi.hoisted(() => ({
  fetchDayData: vi.fn(),
  fetchMealTimes: vi.fn(),
  fetchMealNeeds: vi.fn(),
  fetchNotificationSettings: vi.fn(),
  fetchPendingMeals: vi.fn(),
  loadShoppingStatic: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({
  useAuth: () => ({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1', role: 'viewer' } }),
}))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/thawedItems', () => ({ fetchThawedItemIds: vi.fn(async (_: string, ids: string[]) => ({ data: ids, error: null })) }))
vi.mock('@/lib/compensationData', () => ({
  saveCompensation: vi.fn(async () => ({ data: null, error: null })),
  markCompensationShown: vi.fn(async () => ({ data: null, error: null })),
}))
vi.mock('@/lib/shoppingWeek', () => ({ loadShoppingStatic: mocks.loadShoppingStatic }))
vi.mock('./today/useBatch', () => ({ useBatch: () => ({ status: 'ready', batch: null }) }))
vi.mock('@/lib/profiles', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/profiles')>()), fetchMealTimes: mocks.fetchMealTimes }))
vi.mock('@/lib/today', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/today')>()), fetchDayData: mocks.fetchDayData }))
vi.mock('@/lib/mealNeedsSync', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/mealNeedsSync')>()), fetchMealNeeds: mocks.fetchMealNeeds }))
vi.mock('@/lib/notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications')>()),
  fetchNotificationSettings: mocks.fetchNotificationSettings,
}))
vi.mock('@/lib/pendingMeals', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/pendingMeals')>()), fetchPendingMeals: mocks.fetchPendingMeals }))

const NOW = new Date(`${DAY}T08:00:00`)

// Un desayuno libre enorme: pasa del umbral.
const excess = (kcal = 1600, extra: Partial<DayData> = {}) =>
  dayData({
    confirmations: [
      { date: DAY, meal: 'breakfast', missing: [], logs: [{ userId: 'u1', status: 'free', awaySize: null, macros: { kcal, protein: 90, carbs: 0, fat: 0 } }] },
    ],
    ...extra,
  })

function accepted(data: DayData) {
  const view = { ...buildDayView(data, DAY), reserved: { date: DAY, grams: new Map(), blocked: new Set<string>() } }
  const compensation = proposeCompensation(view, 'u1', DAY, NOW)!
  const record: CompensationRecord = { userId: 'u1', date: DAY, shownAt: 'x', choice: 'accepted', compensation }
  return { compensation, data: { ...data, records: [record], lightenings: [compensation] } }
}

function setup(data: DayData, url = `/?dia=${DAY}&vista=mia`) {
  mocks.fetchDayData.mockResolvedValue({ data, error: null })
  // Solo queda hoy por comer antes de la compra.
  mocks.loadShoppingStatic.mockResolvedValue({ data: { data, range: { dates: [DAY] }, views: [{ date: DAY, view: buildDayView(data, DAY) }] }, error: null })
  const router = createMemoryRouter(
    [
      { path: '/', element: <TodayPage /> },
      { path: '/comida/:date/:meal', element: <ConfirmMealPage /> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  mocks.fetchMealTimes.mockResolvedValue({ data: DEFAULT_MEAL_TIMES, error: null })
  mocks.fetchMealNeeds.mockResolvedValue({ data: [], error: null })
  mocks.fetchNotificationSettings.mockResolvedValue({ data: DEFAULT_NOTIFICATION_SETTINGS, error: null })
  mocks.fetchPendingMeals.mockResolvedValue({ data: [], error: null })
  vi.mocked(saveCompensation).mockClear()
})
afterEach(() => vi.useRealTimers())

describe('TodayPage · aligerar un exceso', () => {
  it('ofrece aligerar; «Hoy no» lo calla con un «Deshacer»', async () => {
    setup(excess())
    // El título sale en la lista de arriba y en la propuesta.
    expect(await screen.findByText('El día queda en')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /^Hoy vas a pasarte ~/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Hoy no' }))
    expect(saveCompensation).toHaveBeenLastCalledWith('h1', 'u1', DAY, { choice: 'rejected' })
    expect(await screen.findByText('Vale, hoy se queda como está.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(saveCompensation).toHaveBeenLastCalledWith('h1', 'u1', DAY, { choice: null })
  })

  it('con la propuesta delante no pide a la vez añadir proteína', async () => {
    const short = dayData().profiles.map((profile) => (profile.userId === 'u1' ? { ...profile, proteinGPerKg: 3.5 } : profile))
    setup(excess(1600, { profiles: short }))
    // El título sale en la lista de arriba y en la propuesta.
    expect(await screen.findByText('El día queda en')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /^Hoy vas a pasarte ~/ })).toBeInTheDocument()
    for (const toggle of document.querySelectorAll<HTMLElement>('article button[aria-expanded="false"]')) await userEvent.click(toggle)
    expect(screen.queryByText(/faltan ~\d+ g de proteína/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /falta proteína/i })).not.toBeInTheDocument()
  })

  it('aceptar guarda la propuesta', async () => {
    setup(excess())
    await userEvent.click(await screen.findByRole('button', { name: /^Aligerar/ }))
    expect(vi.mocked(saveCompensation).mock.lastCall![3]).toMatchObject({ choice: 'accepted' })
  })

  it('aceptado: fila con «Deshacer» y, en la comida, «Aligerada» y «Volver a lo normal»', async () => {
    const { compensation, data } = accepted(excess(900))
    setup(data)
    expect(await screen.findByText(/El día queda en ~|kcal sin compensar/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Aligerar/ })).not.toBeInTheDocument()
    const reduced = compensation.meals.find((meal) => !meal.dropped)!
    for (const toggle of document.querySelectorAll<HTMLElement>('article button[aria-expanded="false"]')) await userEvent.click(toggle)
    expect(screen.getAllByText('Aligerada').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/^antes/).length).toBeGreaterThan(0)
    await userEvent.click(screen.getAllByRole('button', { name: 'Volver a lo normal' })[0])
    const saved = vi.mocked(saveCompensation).mock.lastCall![3].compensation
    expect((saved?.meals ?? []).length).toBeLessThan(compensation.meals.length)
    expect(reduced.lines.length).toBeGreaterThan(0)
  })

  it('aceptar y deshacer no desmontan el aviso ni el sitio de las comidas', async () => {
    const before = excess(2600)
    setup(before)
    const button = await screen.findByRole('button', { name: /^Aligerar/ })
    const notice = screen.getByText('Hay una propuesta para aligerar lo que queda.').parentElement!
    const card = notice.querySelector('.rounded-card')
    const snack = document.getElementById(`meal-${DAY}-snack`)!.parentElement
    const after = accepted(before).data
    mocks.fetchDayData.mockResolvedValue({ data: after, error: null })
    await userEvent.click(button)
    expect(await screen.findByText('Quitada')).toBeInTheDocument()
    expect(document.getElementById(`meal-${DAY}-snack`)!.parentElement).toBe(snack)
    expect(notice.querySelector('.rounded-card')).toBe(card)
    mocks.fetchDayData.mockResolvedValue({ data: before, error: null })
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(screen.queryByText('Quitada')).not.toBeInTheDocument())
    expect(await screen.findByRole('button', { name: /^Aligerar/ })).toBeInTheDocument()
    expect(notice.querySelector('.rounded-card')).toBe(card)
    expect(document.getElementById(`meal-${DAY}-snack`)!.parentElement).toBe(snack)
  })

  it('la merienda quitada se dice, sin «He comido esto»', async () => {
    const { compensation, data } = accepted(excess(2600))
    expect(compensation.meals.find((meal) => meal.meal === 'snack')?.dropped).toBe(true)
    setup(data)
    const card = (await screen.findByText('Quitada')).closest('article')!
    expect(within(card).getByText('Yogur').closest('h2')).toHaveClass('line-through')
    expect(card).not.toHaveTextContent('He comido esto')
    expect(screen.getByText(/kcal sin compensar/)).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: /Merienda/ }))
    expect(within(card).getByText('Hoy no te hace falta')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Volver a lo normal' })).toBeInTheDocument()
  })

  it('en «Casa», quien no se pasó ve de quién es el aligerado, sin motivo ni botones', async () => {
    const { compensation } = accepted(excess(900))
    const theirs = { ...compensation, userId: 'u2' }
    setup(dayData({ lightenings: [theirs] }), `/?dia=${DAY}&vista=casa`)
    await screen.findByText('Desayuno · 8:00')
    for (const toggle of document.querySelectorAll<HTMLElement>('article button[aria-expanded="false"]')) await userEvent.click(toggle)
    await waitFor(() => expect(screen.getAllByText('aligerada').length).toBeGreaterThan(0))
    expect(screen.getAllByText('aligerada')[0].closest('[role="group"]')).toHaveAccessibleName('Laura')
    expect(screen.queryByRole('button', { name: 'Volver a lo normal' })).not.toBeInTheDocument()
    expect(screen.queryByText(/^antes/)).not.toBeInTheDocument()
    expect(screen.queryByText(/pasarte|El día queda|sin compensar/)).not.toBeInTheDocument()
  })

  it('confirmar la merienda quitada avisa de que no apunta nada de ella', async () => {
    const { data } = accepted(excess(2600))
    vi.setSystemTime(new Date(`${DAY}T22:00:00`))
    setup(data, confirmMealPath(DAY, 'snack', { person: 'yo' }))
    expect(await screen.findByText(/Hoy la quitaste para aligerar/)).toBeInTheDocument()
  })
})

describe('TodayPage · cena ligera', () => {
  const yogur = makeFood('f-yp', 'Yogur proteico natural', 60, 10, 4, 0, { category: 'other' })
  const stockOf = (foodId: string) => ({
    id: `s-${foodId}`,
    foodId,
    dishId: null,
    location: 'fridge' as const,
    openedOn: null,
    listWeek: null,
    createdAt: `${DAY}T00:00:00Z`,
    quantity: 500,
  })
  const home = () => excess(1800, { foods: [...Object.values(FOODS), yogur], stock: [stockOf(yogur.id), stockOf(FOODS.salmon.id)] })

  it('la ofrece en la misma propuesta, con su botón', async () => {
    setup(home())
    expect(await screen.findByText(/Aligerar no basta, así que la cena pasa a una ligera/)).toBeInTheDocument()
    expect(screen.getByText('Cena ligera')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Aligerar y cenar ligero' }))
    const saved = vi.mocked(saveCompensation).mock.lastCall![3]
    expect(saved.compensation?.meals.find((meal) => meal.meal === 'dinner')?.light?.items[0].foodId).toBe(yogur.id)
  })

  it('aceptada: la tarjeta es la cena ligera, avisa de lo descongelado y se puede volver', async () => {
    const { data } = accepted(home())
    setup(data)
    expect(await screen.findByText(/con cena ligera|y cena ligera/i)).toBeInTheDocument()
    for (const toggle of document.querySelectorAll<HTMLElement>('article button[aria-expanded="false"]')) await userEvent.click(toggle)
    expect(screen.getByRole('heading', { name: 'Yogur proteico natural' })).toBeInTheDocument()
    expect(screen.getByText('Cena ligera')).toBeInTheDocument()
    expect(screen.getByText('En lugar de: Salmón con patata. Lo que no uses sigue en tu stock.')).toBeInTheDocument()
    expect(await screen.findByText('Ya descongelado: salmón')).toBeInTheDocument()
    const dinner = document.getElementById(`meal-${DAY}-dinner`)!
    await userEvent.click(within(dinner).getByRole('button', { name: 'Volver a lo normal' }))
    const saved = vi.mocked(saveCompensation).mock.lastCall![3].compensation
    expect(saved?.meals.some((meal) => meal.light) ?? false).toBe(false)
  })
})

describe('TodayPage · elegir la cena ligera', () => {
  const other = { category: 'other' as const }
  const yogur = makeFood('f-yp', 'Yogur proteico natural', 60, 10, 4, 0, other)
  const atun = makeFood('f-atun', 'Atún al natural', 100, 23, 0, 1, other)
  const gambas = makeFood('f-gamba', 'Gambas cocidas', 90, 20, 0, 1, other)
  const tomate = makeFood('f-tomate', 'Tomate', 20, 1, 3, 0, other)
  const judias = makeFood('f-judias', 'Judías verdes', 31, 2, 5, 0, other)
  const manzana = makeFood('f-manzana', 'Manzana', 52, 0.3, 14, 0.2, other)
  const foods = [yogur, atun, gambas, tomate, judias, manzana]
  const stockOf = (foodId: string, quantity = 300) => ({
    id: `s-${foodId}`,
    foodId,
    dishId: null,
    location: 'fridge' as const,
    openedOn: null,
    listWeek: null,
    createdAt: `${DAY}T00:00:00Z`,
    quantity,
  })
  const home = () => excess(1800, { foods: [...Object.values(FOODS), ...foods], stock: foods.map((food) => stockOf(food.id)) })
  const savedLight = () => vi.mocked(saveCompensation).mock.lastCall![3].compensation!.meals.find((meal) => meal.light)!.light!

  async function openSheet() {
    setup(home())
    await userEvent.click(await screen.findByRole('button', { name: 'Elegir otra cena ligera' }))
    return screen.getByRole('dialog', { name: 'Elige tu cena ligera' })
  }

  it('monta tres, «Móntame otra» añade sin repetir hasta agotarlas y se guarda la elegida', async () => {
    const sheet = await openSheet()
    await within(sheet).findAllByRole('radio')
    const names = () => within(sheet).getAllByRole('radio').map((radio) => radio.closest('label')!.querySelector('span > span')!.textContent)
    expect(names()).toHaveLength(3)
    expect(within(sheet).getAllByRole('radio')[0]).toBeChecked()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Móntame otra' }))
    expect(names()).toHaveLength(4)
    expect(within(sheet).getAllByRole('radio')[3]).toBeChecked()
    for (let more = within(sheet).queryByRole('button', { name: 'Móntame otra' }); more; more = within(sheet).queryByRole('button', { name: 'Móntame otra' })) {
      await userEvent.click(more)
    }
    expect(within(sheet).getByText('No hay más combinaciones')).toBeInTheDocument()
    expect(new Set(names()).size).toBe(names().length)
    await userEvent.click(within(sheet).getAllByRole('radio')[1])
    const chosen = names()[1]!
    await userEvent.click(within(sheet).getByRole('button', { name: 'Elegir esta cena' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText(chosen)).toBeInTheDocument()
    expect(saveCompensation).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Aligerar y cenar ligero' }))
    expect(savedLight().name).toBe(chosen)
  })

  it('al cambiarla no deja pasarse de lo libre y queda «Cambiada por ti»', async () => {
    const sheet = await openSheet()
    await userEvent.click(await within(sheet).findByRole('button', { name: 'Cambiar cantidades o alimentos' }))
    const dialog = screen.getByRole('dialog', { name: 'Cambiar la cena' })
    const [field] = within(dialog).getAllByRole('textbox')
    await userEvent.clear(field)
    await userEvent.type(field, '900')
    expect(within(dialog).getByText('Solo hay 300 g libres')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Usar esta cena' })).toBeDisabled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Poner 300 g' }))
    expect(field).toHaveValue('300')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Añadir alimento' }))
    const add = screen.getByRole('dialog', { name: 'Añadir alimento' })
    // Solo lo libre: el salmón del plan no está en casa.
    expect(within(add).queryByText('Salmón')).not.toBeInTheDocument()
    await userEvent.type(within(add).getByRole('searchbox'), 'manz')
    await userEvent.click(within(add).getByRole('button', { name: /Manzana/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Usar esta cena' }))
    expect(screen.getByText('Cambiada por ti')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Aligerar y cenar ligero' }))
    expect(savedLight().items.map((item) => item.grams)).toContain(300)
    expect(savedLight().items.map((item) => item.foodId)).toContain(manzana.id)
  })

  it('si falla al guardar, la cena sigue elegida', async () => {
    vi.mocked(saveCompensation).mockResolvedValueOnce({ data: null, error: { message: 'x' } } as Awaited<ReturnType<typeof saveCompensation>>)
    setup(home())
    await userEvent.click(await screen.findByRole('button', { name: 'Aligerar y cenar ligero' }))
    expect(await screen.findByText(/No se ha podido guardar la cena/)).toBeInTheDocument()
    expect(screen.getByText('Cena ligera')).toBeInTheDocument()
  })

  it('sin nada libre solo aligera y lo dice', async () => {
    setup(excess(1800))
    expect(await screen.findByText('Hoy no hay cena ligera')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Elegir otra cena ligera' })).not.toBeInTheDocument()
  })
})

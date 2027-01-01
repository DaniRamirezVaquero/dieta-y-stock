import type { ExtraMeal } from '@/lib/extraMeals'
import type { MealLog } from '@/lib/mealLogs'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { formatDecimal } from '@/lib/decimal'
import { DAY, DANIEL_PROFILE, dayData, LAURA_PROFILE, measurement, PROTEIN_SHORT_PROFILES } from '@/test/dayData'
import { FOODS, SALMON_CON_PATATA, dishItem, foodItem, makeDiet, makeFood, option, slot } from '@/test/dayFixtures'
import { DEFAULT_MEAL_TIME, DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { DEFAULT_NOTIFICATION_SETTINGS } from '@/lib/notifications'
import { formatToday, TodayPage } from './TodayPage'
import { clearConfirmed, markConfirmed } from './today/justConfirmed'

const mocks = vi.hoisted(() => ({
  confirmExtraMeal: vi.fn(),
  undoExtraMeal: vi.fn(),
  useAuth: vi.fn(),
  fetchMembers: vi.fn(),
  fetchInviteCode: vi.fn(),
  fetchDayData: vi.fn(),
  fetchPendingMeals: vi.fn(),
  undoMealConfirmation: vi.fn(),
  fetchMealTimes: vi.fn(),
  fetchMealNeeds: vi.fn(),
  fetchNotificationSettings: vi.fn(),
  setStockQuantity: vi.fn(),
  addMealAddition: vi.fn(),
  fetchStockScraps: vi.fn(),
}))

vi.mock('@/lib/extraMealsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/extraMealsApi')>()),
  confirmExtraMeal: mocks.confirmExtraMeal,
  undoExtraMeal: mocks.undoExtraMeal,
}))
vi.mock('@/lib/mealAdditions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealAdditions')>()),
  addMealAddition: mocks.addMealAddition,
}))

vi.mock('@/lib/stock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/stock')>()),
  setStockQuantity: mocks.setStockQuantity,
}))

vi.mock('@/lib/stockScraps', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/stockScraps')>()),
  fetchStockScraps: mocks.fetchStockScraps,
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/household', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/household')>()),
  fetchMembers: mocks.fetchMembers,
  fetchInviteCode: mocks.fetchInviteCode,
}))
vi.mock('@/lib/profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/profiles')>()),
  fetchMealTimes: mocks.fetchMealTimes,
}))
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
vi.mock('@/lib/pendingMeals', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pendingMeals')>()),
  fetchPendingMeals: mocks.fetchPendingMeals,
}))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealLogs')>()),
  undoMealConfirmation: mocks.undoMealConfirmation,
}))

const signedIn = (role: 'admin' | 'viewer') => ({
  status: 'signedIn',
  session: { user: { id: 'u1' } },
  membership: { householdId: 'h1', householdName: 'Casa', role, displayName: 'x' },
})

// Plegadas por defecto (salvo «Ahora»): despliega todas para leer su contenido.
async function expandAll() {
  await screen.findByText('Desayuno · 8:00')
  for (const toggle of document.querySelectorAll<HTMLElement>('article button[aria-expanded="false"]:not([aria-haspopup])')) {
    await userEvent.click(toggle)
  }
}

// En un día que no es hoy los avisos de la dieta van plegados en la tarjeta de kcal.
async function openWarnings() {
  await userEvent.click(await screen.findByRole('button', { name: /^(Te falta proteína|Os falta proteína|Falta proteína|Batido sin añadir)/ }))
}

// Casi todo se prueba en «Casa», con las dos personas a la vista; «Mi día» tiene sus pruebas aparte.
function setup(url = `/?dia=${DAY}`, view: 'casa' | 'mia' = 'casa') {
  if (view === 'casa') url += `${url.includes('?') ? '&' : '?'}vista=casa`
  const router = createMemoryRouter(
    [
      { path: '/', element: <TodayPage /> },
      { path: '/mas/dietas/importar', element: <p>Pantalla importar</p> },
      { path: '/ficha/:date/:meal', element: <p>Pantalla ficha</p> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return router
}

// Almuerzo con dos opciones: la de la casa (lentejas) y un salmón que Laura elige para sí.
function withOwnLunch() {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const lunch = diet.slots.find((item) => item.meal === 'lunch')!
  const salmon = option('Salmón para una', [dishItem(SALMON_CON_PATATA)])
  const options = [lunch.options[0], salmon]
  const withTwo = { ...diet, slots: diet.slots.map((item) => (item === lunch ? { ...lunch, options, allOptions: options } : item)) }
  return dayData({
    diets: [withTwo],
    dietsById: new Map([[withTwo.id, withTwo]]),
    plan: { choices: [], personChoices: [{ date: DAY, meal: 'lunch', userId: 'u2', optionId: salmon.id }], away: [], batches: [] },
  })
}

// Desayuno con dos opciones marcadas: se turnan (fase 33).
function withTwoBreakfasts() {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const breakfast = diet.slots.find((item) => item.meal === 'breakfast')!
  const options = [breakfast.options[0], option('Tostadas con huevo', [])]
  const withTwo = { ...diet, slots: diet.slots.map((item) => (item === breakfast ? { ...breakfast, options, allOptions: options } : item)) }
  return dayData({ diets: [withTwo], dietsById: new Map([[withTwo.id, withTwo]]) })
}

// Los dos comen la misma opción propia, distinta de la de la casa.
function withSharedOwnBreakfast() {
  const base = withTwoBreakfasts()
  const breakfast = base.dietsById.get('d1')!.slots.find((item) => item.meal === 'breakfast')!
  const [house, own] = breakfast.options
  return {
    ...base,
    plan: {
      choices: [{ date: DAY, meal: 'breakfast' as const, optionId: house.id }],
      personChoices: ['u1', 'u2'].map((userId) => ({ date: DAY, meal: 'breakfast' as const, userId, optionId: own.id })),
      away: [],
      batches: [],
    },
  }
}

// Merienda con dos opciones que se turnan y Daniel tomando el batido en lugar de ella (fase 36 H).
function withReplacedSnack() {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const snack = diet.slots.find((item) => item.meal === 'snack')!
  const options = [snack.options[0], option('Fruta de merienda', [])]
  const withTwo = { ...diet, slots: diet.slots.map((item) => (item === snack ? { ...snack, options, allOptions: options } : item)) }
  const profiles = base.profiles.map((profile) =>
    profile.userId === 'u1'
      ? { ...profile, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeReplacesMeal: true }
      : profile,
  )
  return dayData({ profiles, diets: [withTwo], dietsById: new Map([[withTwo.id, withTwo]]) })
}

describe('TodayPage', () => {
  it('de madrugada, antes de la hora a la que empieza el día, sigue en el anterior', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(new Date(`${DAY}T01:00:00`).getTime() + 24 * 60 * 60 * 1000))
    // La copia del móvil del usuario conectado en estas pruebas.
    localStorage.setItem('day-cutoff:u1', '04:00')
    mocks.fetchDayData.mockResolvedValue({ data: dayData(), error: null })
    setup('/')

    await screen.findAllByRole('article')
    expect(mocks.fetchDayData).toHaveBeenCalledWith('h1', DAY)
    expect(screen.queryByRole('link', { name: 'Volver a hoy' })).not.toBeInTheDocument()
  })

  it('con el batido sin marcar, la comida apuntada no lo repite ni lo cuenta en su panel', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T22:00:00`))
    const profiles = [{ ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id }, LAURA_PROFILE]
    const auto = { userId: 'u1', status: 'eaten' as const, awaySize: null, macros: null, autoConfirmed: true as const }
    const data = dayData({ profiles, confirmations: [{ date: DAY, meal: 'snack', missing: [], logs: [auto] }] })
    const daniel = buildDayView(data, DAY).people[0].portions!
    const withoutShake = daniel.meals.snack!.macros.kcal - (daniel.shake!.grams * FOODS.whey.kcal) / 100
    mocks.fetchDayData.mockResolvedValue({ data, error: null })
    setup(`/?dia=${DAY}`, 'mia')
    await expandAll()

    const card = screen.getByText(/^Merienda · /).closest('article')!
    expect(card).toHaveTextContent(/sin marcar/)
    expect(card).not.toHaveTextContent('Batido · Daniel')
    expect(within(card).getByText(`${formatDecimal(withoutShake, 0)} kcal`)).toBeInTheDocument()
  })

  it('confirmada, el batido añadido que se tomó sigue en su panel, sobre superficie', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T22:00:00`))
    const profiles = [{ ...DANIEL_PROFILE, shakeEnabled: true, shakeFoodId: FOODS.whey.id }, LAURA_PROFILE]
    const added = { id: 'a1', date: DAY, meal: 'snack' as const, userId: 'u1', foodId: FOODS.whey.id, grams: 35, kind: 'shake' as const }
    const log = {
      userId: 'u1',
      status: 'eaten' as const,
      awaySize: null,
      macros: null,
      detail: { v: 1 as const, mains: {}, lines: { [`shake:${FOODS.whey.id}:u1`]: 35 }, other: [], added: [], byEye: [], finished: [] },
    }
    const data = dayData({ profiles, additions: [added], confirmations: [{ date: DAY, meal: 'snack', missing: [], logs: [log] }] })
    mocks.fetchDayData.mockResolvedValue({ data, error: null })
    setup(`/?dia=${DAY}`, 'mia')
    await expandAll()

    const card = screen.getByText(/^Merienda · /).closest('article')!
    const row = within(card).getByText('+ Batido')
    expect(row.closest('div.rounded-inner')).toHaveClass('bg-card')
    expect(card).toHaveTextContent(/35\s?g/)
  })

  it.each([
    ['eaten' as const, true],
    ['away' as const, false],
  ])('al volver de confirmar (%s), la tapa cae solo si la comida queda confirmada', async (status, lid) => {
    const log = (userId: string) => ({ userId, status, awaySize: status === 'away' ? ('normal' as const) : null, macros: null })
    const data = dayData({ confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: [log('u1'), log('u2')] }] })
    mocks.fetchDayData.mockResolvedValue({ data, error: null })
    markConfirmed({ date: DAY, meal: 'lunch', userIds: ['u1', 'u2'] })
    setup()

    const card = (await screen.findByText(/^Almuerzo · /)).closest('article')!
    const header = within(card).getByRole('button', { name: /Almuerzo/ })
    // La tapa cae cuando la tarjeta ya se ve, no al montar.
    expect(card.querySelector('[data-confirm-lid]')).toBeNull()
    // El gesto ya cuenta como en marcha aunque la tapa no haya salido (issue 386).
    expect(card).toHaveAttribute('data-celebrating', 'arrive')
    if (lid) await waitFor(() => expect(card.querySelector('[data-confirm-lid]')).not.toBeNull())
    // Bajo la tapa sigue abierta; acabado el gesto queda plegada.
    expect(header).toHaveAttribute('aria-expanded', String(lid))
    await waitFor(() => expect(card.querySelector('[data-confirm-lid]')).toBeNull(), { timeout: 2000 })
    expect(header).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => expect(card).not.toHaveAttribute('data-celebrating'), { timeout: 2000 })
    clearConfirmed()
  })

  it('confirmada con la whey «a ojo» (sin línea guardada), el batido añadido sigue en su panel', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T22:00:00`))
    const profiles = [{ ...DANIEL_PROFILE, shakeEnabled: true, shakeFoodId: FOODS.whey.id }, LAURA_PROFILE]
    const added = { id: 'a1', date: DAY, meal: 'snack' as const, userId: 'u1', foodId: FOODS.whey.id, grams: 35, kind: 'shake' as const }
    const log = {
      userId: 'u1',
      status: 'eaten' as const,
      awaySize: null,
      macros: null,
      detail: { v: 1 as const, mains: {}, lines: {}, other: [], added: [], byEye: [], finished: [] },
    }
    const base = dayData({ profiles, additions: [added], confirmations: [{ date: DAY, meal: 'snack', missing: [], logs: [log] }] })
    const foods = base.foods.map((food) => (food.id === FOODS.whey.id ? { ...food, stockMode: 'presence' as const } : food))
    mocks.fetchDayData.mockResolvedValue({ data: { ...base, foods }, error: null })
    setup(`/?dia=${DAY}`, 'mia')
    await expandAll()

    const card = screen.getByText(/^Merienda · /).closest('article')!
    expect(within(card).getByText('+ Batido')).toBeInTheDocument()
  })

  // Confirmada con cosas puestas en «+ Añadir» de la pantalla de confirmar (`detail.added`).
  async function confirmedWithAdded(meal: 'lunch' | 'snack', added: Array<{ foodId: string; grams: number }>, lines: Record<string, number> = {}) {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T22:00:00`))
    const profiles = [{ ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id }, LAURA_PROFILE]
    const detail = {
      v: 1 as const,
      mains: {},
      lines,
      other: [],
      added: added.map((item, index) => ({ ...item, key: `a${index + 1}`, userId: 'u1' })),
      byEye: [],
      finished: [],
    }
    const log = { userId: 'u1', status: 'adjusted' as const, awaySize: null, macros: null, detail }
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles, confirmations: [{ date: DAY, meal, missing: [], logs: [log] }] }), error: null })
    setup(`/?dia=${DAY}`, 'mia')
    await expandAll()
    return screen.getByText(meal === 'lunch' ? /^Almuerzo · / : /^Merienda · /).closest('article')!
  }

  it('confirmada, lista en su panel lo añadido al confirmar: alimentos sueltos y el batido', async () => {
    const card = await confirmedWithAdded('lunch', [
      { foodId: FOODS.pavo.id, grams: 85 },
      { foodId: FOODS.whey.id, grams: 35 },
    ])

    const food = within(card).getByText(`+ ${FOODS.pavo.name}`)
    expect(food.closest('div.rounded-inner')).toHaveTextContent(/85\s?g/)
    expect(within(card).getByText('+ Batido')).toBeInTheDocument()
    expect(card).toHaveTextContent(/35\s?g/)
  })

  it('confirmada, en una comida sin principales también lista lo añadido al confirmar', async () => {
    const card = await confirmedWithAdded('snack', [{ foodId: FOODS.pavo.id, grams: 85 }])

    expect(within(card).getByText(`+ ${FOODS.pavo.name}`)).toBeInTheDocument()
  })

  it('con el batido del plan quitado y vuelto a añadir al confirmar, sale una sola vez', async () => {
    const card = await confirmedWithAdded('snack', [{ foodId: FOODS.whey.id, grams: 45 }], { [`shake:${FOODS.whey.id}:u1`]: 0 })

    expect(within(card).getAllByText('+ Batido')).toHaveLength(1)
    expect(card).toHaveTextContent(/45\s?g/)
  })

  it('lo añadido y dejado a 0 al confirmar no sale', async () => {
    const card = await confirmedWithAdded('lunch', [{ foodId: FOODS.pavo.id, grams: 0 }])

    expect(within(card).queryByText(`+ ${FOODS.pavo.name}`)).not.toBeInTheDocument()
  })

  // Confirmada con un alimento que se había añadido al plan desde «Hoy» (`meal_additions`).
  async function confirmedWithPlanned(status: 'eaten' | 'adjusted' | 'skipped', lines?: Record<string, number>) {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T22:00:00`))
    const added = { id: 'a1', date: DAY, meal: 'snack' as const, userId: 'u1', foodId: FOODS.pavo.id, grams: 85, kind: 'protein' as const }
    const detail = lines && { v: 1 as const, mains: {}, lines, other: [], added: [], byEye: [], finished: [] }
    const log = { userId: 'u1', status, awaySize: null, macros: null, detail }
    const data = dayData({ additions: [added], confirmations: [{ date: DAY, meal: 'snack', missing: [], logs: [log] }] })
    mocks.fetchDayData.mockResolvedValue({ data, error: null })
    setup(`/?dia=${DAY}`, 'mia')
    await expandAll()
    return screen.getByText(/^Merienda · /).closest('article')!
  }

  it('confirmada sin tocar las cantidades, sigue listando lo añadido al plan', async () => {
    const card = await confirmedWithPlanned('eaten')

    const row = within(card).getByText(`+ ${FOODS.pavo.name}`)
    expect(row.closest('div.rounded-inner')).toHaveTextContent(/85\s?g/)
  })

  it('lo añadido al plan sale con la cantidad que se corrigió al confirmar', async () => {
    const card = await confirmedWithPlanned('adjusted', { [`added:${FOODS.pavo.id}:u1`]: 60 })

    const row = within(card).getByText(`+ ${FOODS.pavo.name}`)
    expect(row.closest('div.rounded-inner')).toHaveTextContent(/60\s?g/)
  })

  it('lo añadido al plan y quitado al confirmar no sale', async () => {
    const card = await confirmedWithPlanned('adjusted', { [`added:${FOODS.pavo.id}:u1`]: 0 })

    expect(within(card).queryByText(`+ ${FOODS.pavo.name}`)).not.toBeInTheDocument()
  })

  it('en una comida saltada no sale lo añadido al plan', async () => {
    const card = await confirmedWithPlanned('skipped')

    expect(within(card).queryByText(`+ ${FOODS.pavo.name}`)).not.toBeInTheDocument()
  })

  it('con la comida a medio confirmar, el batido sin marcar va debajo del nombre del plato', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T22:00:00`))
    const profiles = [{ ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id }, LAURA_PROFILE]
    const auto = { userId: 'u1', status: 'eaten' as const, awaySize: null, macros: null, autoConfirmed: true as const }
    const data = dayData({ profiles, confirmations: [{ date: DAY, meal: 'snack', missing: [], logs: [auto] }] })
    mocks.fetchDayData.mockResolvedValue({ data, error: null })
    setup(`/?dia=${DAY}`)
    await expandAll()

    const card = screen.getByText(/^Merienda · /).closest('article')!
    const title = within(card).getByRole('heading', { level: 2 })
    const pending = within(card).getByText(/sin marcar/)
    expect(title.compareDocumentPosition(pending) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('al mover el batido, el foco pasa al aviso en lugar de perderse', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T09:00:00`))
    const profiles = [{ ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id }, LAURA_PROFILE]
    const base = dayData().dietsById.get('d1')!
    const diet = { ...base, slots: [...base.slots, slot('mid_morning', [option('Fruta', [foodItem(FOODS.yogur, 125)])])] }
    const data = dayData({ profiles, diets: [diet], dietsById: new Map([[diet.id, diet]]) })
    const { grams } = buildDayView(data, DAY).people[0].portions!.shake!
    const moved = { id: 'a1', date: DAY, meal: 'mid_morning' as const, userId: 'u1', foodId: FOODS.whey.id, grams, kind: 'shake' as const }
    mocks.fetchDayData
      .mockResolvedValueOnce({ data, error: null })
      // Una recarga real trae el stock en un array nuevo.
      .mockResolvedValue({ data: { ...data, stock: [...data.stock], additions: [moved] }, error: null })
    mocks.addMealAddition.mockResolvedValue({ data: moved, error: null })
    setup(`/?dia=${DAY}`, 'mia')
    await expandAll()

    await userEvent.click(screen.getByRole('button', { name: 'Mover el batido de Daniel a media mañana' }))

    const notice = await screen.findByText(/Batido de Daniel pasado a/)
    await waitFor(() => expect(document.activeElement).toContainElement(notice))
    expect(document.activeElement).not.toBe(document.body)
  })

  it('en la comida que el batido sustituye no ofrece cambiar de opción', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: withReplacedSnack(), error: null })
    setup(`/?dia=${DAY}`, 'mia')
    await expandAll()
    expect(screen.getByRole('heading', { name: 'Batido' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cambiar merienda' })).not.toBeInTheDocument()
  })

  it('en «Casa» no ofrece cambiar el desayuno si todos comen una opción propia', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: withSharedOwnBreakfast(), error: null })
    setup()
    await expandAll()
    expect(screen.queryByRole('button', { name: 'Cambiar desayuno' })).not.toBeInTheDocument()
  })

  it('«Cambiar desayuno» solo sale en la comida ligera con turno', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: withTwoBreakfasts(), error: null })
    setup()
    await expandAll()
    expect(screen.getAllByRole('button', { name: 'Cambiar desayuno' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /Cambiar almuerzo/ })).not.toBeInTheDocument()
  })

  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchStockScraps.mockResolvedValue({ data: [], error: null })
    mocks.fetchInviteCode.mockResolvedValue({ data: 'ABCD1234', error: null })
    mocks.fetchMembers.mockResolvedValue({ data: [{ userId: 'u1' }, { userId: 'u2' }], error: null })
    mocks.fetchDayData.mockResolvedValue({ data: dayData(), error: null })
    mocks.fetchMealTimes.mockResolvedValue({ data: DEFAULT_MEAL_TIMES, error: null })
    mocks.useAuth.mockReturnValue(signedIn('admin'))
    mocks.fetchPendingMeals.mockResolvedValue({ data: [], error: null })
    mocks.undoMealConfirmation.mockResolvedValue({ data: null, error: null })
    mocks.fetchMealNeeds.mockResolvedValue({ data: [], error: null })
    mocks.fetchNotificationSettings.mockResolvedValue({ data: DEFAULT_NOTIFICATION_SETTINGS, error: null })
  })
  afterEach(() => vi.useRealTimers())

  it('formatToday es numérico corto con el día abreviado y sin año', () => {
    expect(formatToday(new Date(2026, 11, 19))).toBe('Sáb. 19/12')
    expect(formatToday(new Date(2026, 9, 30))).toBe('Vie. 30/10')
    expect(formatToday(new Date(2027, 0, 2))).toBe('Sáb. 02/01')
  })

  it('el admin con la casa a medias ve el código para invitar', async () => {
    mocks.fetchMembers.mockResolvedValue({ data: [{ userId: 'u1' }], error: null })
    setup()

    expect(await screen.findByText('ABCD-1234')).toBeInTheDocument()
    expect(screen.getByText('Invita a tu pareja')).toBeInTheDocument()
  })

  it('oculta la invitación cuando la pareja ya se ha unido', async () => {
    setup()

    await vi.waitFor(() => expect(mocks.fetchMembers).toHaveBeenCalled())
    await screen.findByText('Desayuno · 8:00')

    expect(screen.queryByText('Invita a tu pareja')).not.toBeInTheDocument()
  })

  it('quien solo consulta no consulta ni ve el código', async () => {
    mocks.useAuth.mockReturnValue(signedIn('viewer'))
    setup()

    await screen.findByText('Desayuno · 8:00')
    expect(mocks.fetchInviteCode).not.toHaveBeenCalled()
    expect(screen.queryByText('Invita a tu pareja')).not.toBeInTheDocument()
  })

  // Un abierto de zanahoria con 30 g: el almuerzo usa 160 g.
  const lowCarrot = {
    id: 's3',
    foodId: FOODS.zanahoria.id,
    dishId: null,
    location: 'fridge' as const,
    openedOn: DAY,
    listWeek: null,
    createdAt: '2026-11-01T10:00:00Z',
    quantity: 30,
  }

  it('«¿Se acabó?» gasta el envase abierto, recarga y lo cuenta', async () => {
    mocks.fetchDayData
      .mockResolvedValueOnce({ data: dayData({ stock: [lowCarrot] }), error: null })
      .mockResolvedValue({ data: dayData(), error: null })
    mocks.setStockQuantity.mockResolvedValue({ data: null, error: null })
    setup()
    await expandAll()

    await userEvent.click(await screen.findByRole('button', { name: '¿Se acabó?' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sí, se acabó' }))

    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 's3', 0, 'consume')
    expect(await screen.findByText('Zanahoria: envase dado por acabado.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '¿Se acabó?' })).not.toBeInTheDocument()
  })

  it('si «¿Se acabó?» falla, lo dice en el aviso y deja reintentar', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [lowCarrot] }), error: null })
    mocks.setStockQuantity.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    setup()
    await expandAll()

    await userEvent.click(await screen.findByRole('button', { name: '¿Se acabó?' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sí, se acabó' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(screen.getByRole('button', { name: '¿Se acabó?' })).not.toHaveAttribute('aria-disabled')
  })

  it('muestra el día pedido con la dieta y las comidas en orden', async () => {
    setup()
    await expandAll()

    expect(await screen.findByRole('heading', { level: 1, name: 'Mar. 03/11' })).toBeInTheDocument()
    expect(screen.getByText('Dieta d1')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Tostadas',
      'Lentejas con pollo',
      'Yogur',
      'Salmón con patata',
    ])
  })

  it('enseña la opción elegida en el plan para ese día', async () => {
    const base = dayData()
    const diet = base.dietsById.get('d1')!
    const lunch = diet.slots.find((item) => item.meal === 'lunch')!
    const other = { ...lunch.options[0], id: 'o-otra', name: 'Otra comida', items: [] }
    const withTwo = { ...diet, slots: diet.slots.map((item) => (item === lunch ? { ...lunch, options: [lunch.options[0], other] } : item)) }
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({
        diets: [withTwo],
        dietsById: new Map([[withTwo.id, withTwo]]),
        plan: { personChoices: [], choices:[{ date: DAY, meal: 'lunch', optionId: 'o-otra' }], away: [], batches: [] },
      }),
      error: null,
    })
    setup()
    await expandAll()

    expect(await screen.findByRole('heading', { level: 2, name: 'Otra comida' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'Lentejas con pollo' })).not.toBeInTheDocument()
  })

  it('con opciones distintas dice quién come qué y cada persona ve lo suyo', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: withOwnLunch(), error: null })
    setup()
    await expandAll()

    const lunch = document.getElementById(`meal-${DAY}-lunch`) as HTMLElement
    // La cabecera se queda en la hora: cada plato va en el panel de quien lo come.
    expect(within(lunch).queryByRole('heading')).not.toBeInTheDocument()
    const daniel = within(within(lunch).getByRole('group', { name: 'Daniel' }))
    const laura = within(within(lunch).getByRole('group', { name: 'Laura' }))
    expect(daniel.getByText('Lentejas con pollo')).toBeInTheDocument()
    expect(daniel.getByText('Lentejas')).toBeInTheDocument()
    expect(laura.getByText('Salmón para una')).toBeInTheDocument()
    expect(laura.getByText('Salmón')).toBeInTheDocument()
    // Con ficha, lo fijo no se lista en «Hoy».
    expect(within(lunch).queryByText(/Por persona/)).not.toBeInTheDocument()
  })

  it('quien no tiene medida sigue viendo lo fijo de su opción', async () => {
    const data = withOwnLunch()
    const diet = data.dietsById.get('d1')!
    const slots = diet.slots.map((item) => ({
      ...item,
      options: item.options.map((own) =>
        own.name === 'Salmón para una' ? { ...own, items: [foodItem(FOODS.yogur, 200)] } : own,
      ),
    }))
    const loose = { ...diet, slots }
    mocks.fetchDayData.mockResolvedValue({
      data: {
        ...data,
        diets: [loose],
        dietsById: new Map([[loose.id, loose]]),
        measurements: data.measurements.filter((item) => item.userId !== 'u2'),
      },
      error: null,
    })
    setup()
    await expandAll()

    const lunch = document.getElementById(`meal-${DAY}-lunch`) as HTMLElement
    expect(within(lunch).getByText(/Por persona: Yogur natural 200/)).toBeInTheDocument()
  })

  it('si solo come quien eligió otra cosa, la tarjeta es la de su opción', async () => {
    const data = withOwnLunch()
    const away = [{ date: DAY, meal: 'lunch' as const, userId: 'u1' }]
    mocks.fetchDayData.mockResolvedValue({ data: { ...data, plan: { ...data.plan, away } }, error: null })
    setup()
    await expandAll()

    expect(await screen.findByRole('heading', { level: 2, name: 'Salmón para una' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'Lentejas con pollo' })).not.toBeInTheDocument()
  })

  it('quien come fuera no tiene cantidades en esa comida y su parte no pasa a las demás', async () => {
    const away = { date: DAY, meal: 'lunch' as const, userId: 'u2' }
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ plan: { personChoices: [], choices:[], away: [away], batches: [] } }), error: null })
    setup()
    await expandAll()

    const lunch = (await screen.findByRole('heading', { name: 'Lentejas con pollo' })).closest('article') as HTMLElement
    const laura = within(within(lunch).getByRole('group', { name: 'Laura' }))
    expect(laura.getByText('fuera · estaba planificado')).toBeInTheDocument()
    expect(laura.getByText('No sale del stock')).toBeInTheDocument()
    const dinnerGrams = async () => {
      const dinner = screen.getByRole('heading', { name: 'Salmón con patata' }).closest('article') as HTMLElement
      return [...dinner.querySelectorAll('.text-quantity')].map((node) => node.textContent)
    }
    const withAway = await dinnerGrams()

    cleanup()
    mocks.fetchDayData.mockResolvedValue({ data: dayData(), error: null })
    setup()
    await expandAll()
    await screen.findByRole('heading', { name: 'Salmón con patata' })
    expect(await dinnerGrams()).toEqual(withAway)
  })

  it('un envase abierto de un alimento que no caduca abierto no avisa en calabaza, solo dice que lo uses', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T07:00:00`))
    const opened = { id: 's1', foodId: FOODS.pollo.id, dishId: null, location: 'pantry' as const, openedOn: '2026-01-01', listWeek: null, createdAt: '2026-01-01T10:00:00Z', quantity: 200 }
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [opened] }), error: null })
    setup()
    await expandAll()

    const lunch = (await screen.findByRole('heading', { name: 'Lentejas con pollo' })).closest('article') as HTMLElement
    const row = within(lunch).getByRole('link', { name: /Abierto: Pechuga de pollo/ })
    expect(row).toHaveTextContent('En la despensa · úsalo antes de abrir otro')
    expect(row.querySelector('.text-warning')).toBeNull()
  })

  it('avisa en la comida que lo usa del envase abierto y no en las demás', async () => {
    const opened = { id: 's1', foodId: FOODS.pollo.id, dishId: null, location: 'fridge' as const, openedOn: '2026-01-01', listWeek: null, createdAt: '2026-01-01T10:00:00Z', quantity: 200 }
    const foods = Object.values(FOODS).map((food) => (food.id === FOODS.pollo.id ? { ...food, openDays: 3 } : food))
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [opened], foods }), error: null })
    setup()
    await expandAll()

    const lunch = (await screen.findByRole('heading', { name: 'Lentejas con pollo' })).closest('article') as HTMLElement
    const row = within(lunch).getByRole('link', { name: /Abierto: Pechuga de pollo/ })
    expect(row).toHaveTextContent(/Ya pasó su fecha · 200\sg/)
    expect(row.querySelector('.text-warning')).not.toBeNull()
    const dinner = screen.getByRole('heading', { name: 'Salmón con patata' }).closest('article') as HTMLElement
    expect(within(dinner).queryByText(/Abierto:/)).not.toBeInTheDocument()
  })

  describe('con la comida ya confirmada', () => {
    const logs = ['u1', 'u2'].map((userId) => ({ userId, status: 'eaten' as const, awaySize: null, macros: null }))
    const confirmed = { confirmations: [{ date: DAY, meal: 'lunch' as const, missing: [], logs }] }
    const lunchCard = async () => {
      await expandAll()
      return (await screen.findByRole('heading', { name: 'Lentejas con pollo' })).closest('article') as HTMLElement
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(`${DAY}T16:00:00`))
    })

    it('no ofrece «Ver ficha», ni suelta ni en el «⋯»', async () => {
      mocks.fetchDayData.mockResolvedValue({ data: dayData(confirmed), error: null })
      setup()
      const lunch = await lunchCard()

      expect(within(lunch).queryByRole('link', { name: 'Ver ficha' })).not.toBeInTheDocument()
      await userEvent.click(within(lunch).getByRole('button', { name: 'Más acciones de esta comida' }))
      expect(within(lunch).queryByRole('menuitem', { name: 'Ver ficha' })).not.toBeInTheDocument()
    })

    it('ya no avisa de un abierto pasado de fecha del que queda de sobra', async () => {
      const opened = { id: 's1', foodId: FOODS.pollo.id, dishId: null, location: 'fridge' as const, openedOn: '2026-01-01', listWeek: null, createdAt: '2026-01-01T10:00:00Z', quantity: 2000 }
      const foods = Object.values(FOODS).map((food) => (food.id === FOODS.pollo.id ? { ...food, openDays: 3 } : food))
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ ...confirmed, stock: [opened], foods }), error: null })
      setup()
      const lunch = await lunchCard()

      expect(within(lunch).queryByText(/Abierto:/)).not.toBeInTheDocument()
    })

    it('del que queda poco sigue preguntando «¿Se acabó?», sin fechas ni consejos de antes de cocinar', async () => {
      const foods = Object.values(FOODS).map((food) => (food.id === FOODS.zanahoria.id ? { ...food, openDays: 3 } : food))
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ ...confirmed, stock: [{ ...lowCarrot, openedOn: '2026-01-01' }], foods }), error: null })
      setup()
      const lunch = await lunchCard()

      expect(within(lunch).getByRole('button', { name: '¿Se acabó?' })).toBeInTheDocument()
      expect(within(lunch).getByText('En la nevera · quedan 30\u00a0g', { normalizer: (text) => text })).toBeInTheDocument()
      expect(within(lunch).queryByText(/ya pasó su fecha|abierto hace|Usa ese/)).not.toBeInTheDocument()
    })
  })

  it('avisa de las raciones preparadas del plato de la comida', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T07:00:00`))
    const prepared = { ...{ id: 's1', foodId: FOODS.pollo.id, dishId: null, location: 'fridge' as const, openedOn: '2026-01-01', listWeek: null, createdAt: '2026-01-01T10:00:00Z', quantity: 200 }, id: 's2', foodId: null, dishId: 'd-lentejas', location: 'freezer' as const, openedOn: null, quantity: 3 }
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [prepared] }), error: null })
    setup()
    await expandAll()

    const notice = await screen.findByRole('link', { name: 'Tienes 3 raciones preparadas En el congelador' })
    expect(notice).toHaveAttribute('href', '/stock/s2')
  })

  it('en un día pasado no propone usar lo que hay ahora en casa', async () => {
    const opened = { id: 's1', foodId: FOODS.pollo.id, dishId: null, location: 'pantry' as const, openedOn: '2026-01-01', listWeek: null, createdAt: '2026-01-01T10:00:00Z', quantity: 2000 }
    const prepared = { ...opened, id: 's2', foodId: null, dishId: 'd-lentejas', openedOn: null, quantity: 3 }
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [opened, prepared] }), error: null })
    setup()
    await expandAll()

    expect(await screen.findByRole('heading', { name: 'Lentejas con pollo' })).toBeInTheDocument()
    expect(screen.queryByText(/usa el abierto/)).not.toBeInTheDocument()
    expect(screen.queryByText(/raciones preparadas/)).not.toBeInTheDocument()
  })

  it('sin stock no hay avisos en ninguna comida', async () => {
    setup()
    await expandAll()
    await screen.findByRole('heading', { name: 'Lentejas con pollo' })
    expect(screen.queryByText(/envase abierto/)).not.toBeInTheDocument()
    expect(screen.queryByText(/preparadas/)).not.toBeInTheDocument()
  })

  it('pinta los gramos de los dos lado a lado, más para quien tiene más objetivo', async () => {
    setup()
    await expandAll()

    const lunch = (await screen.findByRole('heading', { name: 'Lentejas con pollo' })).closest('article') as HTMLElement
    expect(within(lunch).getByText('Daniel')).toBeInTheDocument()
    expect(within(lunch).getByText('Laura')).toBeInTheDocument()
    const dinner = screen.getByRole('heading', { name: 'Salmón con patata' }).closest('article') as HTMLElement
    const grams = [...dinner.querySelectorAll('.text-quantity')].map((node) => Number.parseFloat(node.textContent ?? ''))
    // Orden: salmón y patata de Daniel, salmón y patata de Laura.
    expect(grams[0]).toBeGreaterThanOrEqual(grams[2])
    expect(within(lunch).getByRole('link', { name: 'Ver ficha' })).toHaveAttribute('href', `/ficha/${DAY}/lunch?vista=casa`)
  })

  it('el resumen muestra las kcal comidas frente al objetivo de cada uno', async () => {
    setup()

    expect(await screen.findAllByText(/comido [\d.]+ \/ [\d.]+ kcal/)).toHaveLength(2)
  })

  it('avisa de la proteína que no llega a cubrirse', async () => {
    // La víspera: un día pasado ya no avisa de la proteína.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(new Date(`${DAY}T10:00:00`).getTime() - 24 * 60 * 60 * 1000))
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles: PROTEIN_SHORT_PROFILES }), error: null })
    setup()

    await openWarnings()
    // La misma cifra que da la tarjeta de comida de ese día.
    expect(await screen.findAllByText(/^Ese día vas a quedarte en ~\d+ g de proteína$/)).not.toHaveLength(0)
  })

  it('en un día pasado no avisa de la proteína: ya no se puede arreglar', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles: PROTEIN_SHORT_PROFILES }), error: null })
    setup()

    expect(await screen.findByText('Desayuno · 8:00')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /alta proteína/ })).not.toBeInTheDocument()
  })

  it('si solo faltan hidratos no avisa: son margen', async () => {
    setup()

    expect(await screen.findAllByText(/comido [\d.]+ \/ [\d.]+ kcal/)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /^Falta/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/le faltan \d+ g/)).not.toBeInTheDocument()
  })

  it('el batido aparece solo para quien lo tiene activado', async () => {
    const proteinHungry = { ...DANIEL_PROFILE, proteinGPerKg: 2.6, shakeEnabled: true, shakeFoodId: FOODS.whey.id }
    const data = dayData({ profiles: [proteinHungry, dayData().profiles[1]] })
    mocks.fetchDayData.mockResolvedValue({ data, error: null })
    setup()
    await expandAll()

    const panels = (name: string) => screen.getAllByRole('group', { name })
    expect(panels('Daniel').some((panel) => panel.textContent?.includes('Batido'))).toBe(true)
    expect(panels('Laura').some((panel) => panel.textContent?.includes('Batido'))).toBe(false)
  })

  it('sin dieta para el día enlaza a importar', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ diets: [], dietsById: new Map() }), error: null })
    setup()

    expect(await screen.findByText('Aún no hay dieta para este día')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Importar dieta' }))
    expect(await screen.findByText('Pantalla importar')).toBeInTheDocument()
  })

  it('una persona sin medida ve «Añade una medida» y sin cantidades', async () => {
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({ measurements: [measurement('u1', 83, 22)] }),
      error: null,
    })
    setup()

    expect((await screen.findAllByRole('link', { name: 'Añade una medida' })).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Daniel').length).toBeGreaterThan(0)
  })

  it('una persona sin perfil ve «Falta el perfil»', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles: [DANIEL_PROFILE] }), error: null })
    setup()

    expect((await screen.findAllByRole('link', { name: 'Falta el perfil' })).length).toBeGreaterThan(0)
  })

  it('una comida libre dice que no cuenta', async () => {
    const data = dayData()
    const diet = data.dietsById.get('d1')!
    const free = { ...diet, slots: diet.slots.map((slot) => (slot.meal === 'dinner' ? { ...slot, isFree: true } : slot)) }
    mocks.fetchDayData.mockResolvedValue({ data: { ...data, dietsById: new Map([['d1', free]]) }, error: null })
    setup()

    expect(await screen.findByText('Comida libre')).toBeInTheDocument()
  })

  it('una libre marcada copiosa lo dice plegada y queda confirmada, como las demás', async () => {
    const data = dayData()
    const diet = data.dietsById.get('d1')!
    const free = { ...diet, slots: diet.slots.map((slot) => (slot.meal === 'dinner' ? { ...slot, isFree: true } : slot)) }
    const logs = ['u1', 'u2'].map((userId) => ({ userId, status: 'free' as const, awaySize: 'heavy' as const, macros: null }))
    mocks.fetchDayData.mockResolvedValue({
      data: { ...data, dietsById: new Map([['d1', free]]), confirmations: [{ date: DAY, meal: 'dinner', missing: [], logs }] },
      error: null,
    })
    setup()

    await screen.findByRole('button', { name: /Comida libre · copiosa/ })
    expect(screen.getByText('Confirmada')).toBeInTheDocument()
  })

  it('una libre resuelta sola no queda confirmada', async () => {
    const data = dayData()
    const diet = data.dietsById.get('d1')!
    const free = { ...diet, slots: diet.slots.map((slot) => (slot.meal === 'dinner' ? { ...slot, isFree: true } : slot)) }
    const logs = ['u1', 'u2'].map((userId) => ({ userId, status: 'free' as const, awaySize: 'heavy' as const, macros: null, auto: true }))
    mocks.fetchDayData.mockResolvedValue({
      data: { ...data, dietsById: new Map([['d1', free]]), confirmations: [{ date: DAY, meal: 'dinner', missing: [], logs }] },
      error: null,
    })
    setup()

    expect(await screen.findByRole('button', { name: /Comida libre/ })).toBeInTheDocument()
    expect(screen.queryByText('Confirmada')).not.toBeInTheDocument()
  })

  it('un parámetro dia inválido cae a hoy', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 4, 9, 0))
    setup('/?dia=2026-02-30')

    expect(await screen.findByRole('heading', { level: 1, name: 'Mié. 04/11' })).toBeInTheDocument()
    expect(mocks.fetchDayData).toHaveBeenCalledWith('h1', '2026-11-04')
  })

  it('los botones cambian el día y al volver a hoy quitan el parámetro', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 3, 9, 0))
    const router = setup('/', 'mia')

    await userEvent.click(await screen.findByRole('link', { name: 'Día siguiente' }, { timeout: 3000 }))
    expect(router.state.location.search).toBe('?dia=2026-11-04')
    expect(await screen.findByRole('heading', { level: 1, name: 'Mié. 04/11' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('link', { name: 'Día anterior' }))
    expect(router.state.location.search).toBe('')
  })

  it('solo una comida lleva la marca «Ahora», y solo si el día es hoy', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 3, 13, 0))
    setup('/')

    await screen.findByText('Desayuno · 8:00')
    const current = document.querySelectorAll('[aria-current="time"]')
    expect(current).toHaveLength(1)
    expect(current[0]).toHaveTextContent('Almuerzo')
  })

  it('las horas y la comida «Ahora» siguen el horario de quien mira', async () => {
    mocks.fetchMealTimes.mockResolvedValue({
      data: { ...DEFAULT_MEAL_TIMES, workday: { ...DEFAULT_MEAL_TIMES.workday, lunch: '13:00' } },
      error: null,
    })
    // Martes 3 de noviembre (laborable), 14:45: con el almuerzo a las 14:30 aún sería «Ahora»; a las 13:00 ya no.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 3, 14, 45))
    setup('/')

    expect(await screen.findByText('Almuerzo · 13:00')).toBeInTheDocument()
    const current = document.querySelectorAll('[aria-current="time"]')
    expect(current).toHaveLength(1)
    expect(current[0]).toHaveTextContent('Merienda')
  })

  it('otro día no marca ninguna comida como «Ahora»', async () => {
    // «Otro día»: hoy no puede ser DAY.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 10, 9, 0))
    setup()

    await screen.findByText('Desayuno · 8:00')
    expect(document.querySelectorAll('[aria-current="time"]')).toHaveLength(0)
  })

  it('si falla la carga muestra el error y reintenta', async () => {
    mocks.fetchDayData.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido cargar el día. Inténtalo de nuevo.')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByText('Desayuno · 8:00')).toBeInTheDocument()
    expect(mocks.fetchDayData).toHaveBeenCalledTimes(2)
  })

  it('mejora 103: sin la comida del batido del perfil, el batido la crea y se puede confirmar', async () => {
    const hungry = { ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeMeal: 'mid_morning' as const }
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles: [hungry, dayData().profiles[1]] }), error: null })
    setup()

    await expandAll()
    const midMorning = document.getElementById(`meal-${DAY}-mid_morning`) as HTMLElement
    expect(midMorning).toHaveTextContent(/Media mañana/)
    expect(midMorning).toHaveTextContent(/Batido\s*\d+ g/)
    expect(midMorning).not.toHaveTextContent('Batido en la merienda')
    const snack = (await screen.findByRole('heading', { name: 'Yogur' })).closest('article') as HTMLElement
    expect(snack).not.toHaveTextContent(/Batido/)
  })

  it('el batido muestra su dosis en gramos, no en cacitos, y no pasa de 40 g de proteína', async () => {
    const hungry = { ...DANIEL_PROFILE, proteinGPerKg: 3.5, shakeEnabled: true, shakeFoodId: FOODS.whey.id }
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles: [hungry, dayData().profiles[1]] }), error: null })
    setup()
    await expandAll()

    const snack = (await screen.findByRole('heading', { name: 'Yogur' })).closest('article') as HTMLElement
    expect(snack).toHaveTextContent(/\+ Batido\s*50 g/)
    expect(snack).not.toHaveTextContent('cacito')
  })

  it('las kcal van en la cabecera del panel y la línea de macros no las repite', async () => {
    setup()
    await expandAll()

    const lunch = (await screen.findByRole('heading', { name: 'Lentejas con pollo' })).closest('article') as HTMLElement
    expect(lunch).toHaveTextContent(/Daniel\s*\d+ kcal/)
    expect(lunch.textContent).toMatch(/P \d+·H \d+·G \d+/)
    expect(lunch.textContent).not.toMatch(/kcal\s*P \d+/)
  })

  it('con ficha, lo fijo se lee en «Ver ficha» y no en la tarjeta', async () => {
    setup()
    await expandAll()

    const lunch = (await screen.findByRole('heading', { name: 'Lentejas con pollo' })).closest('article') as HTMLElement
    expect(lunch).not.toHaveTextContent(/Por persona|Zanahoria|\(tanda\)/)
    expect(within(lunch).getByRole('link', { name: 'Ver ficha' })).toBeInTheDocument()
  })

  it('con una sola persona hay un único panel a todo el ancho', async () => {
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({ members: [dayData().members[0]], profiles: [DANIEL_PROFILE], measurements: [measurement('u1', 83, 22)] }),
      error: null,
    })
    setup()
    await expandAll()

    const lunch = (await screen.findByRole('heading', { name: 'Lentejas con pollo' })).closest('article') as HTMLElement
    expect(within(lunch).getAllByRole('group')).toHaveLength(1)
  })

  it('si falta el perfil de uno, su aviso lleva icono y enlace', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles: [DANIEL_PROFILE] }), error: null })
    setup()
    await expandAll()

    const lunch = (await screen.findByRole('heading', { name: 'Lentejas con pollo' })).closest('article') as HTMLElement
    expect(within(lunch).getByRole('link', { name: 'Falta el perfil' }).querySelector('svg')).not.toBeNull()
  })

  it('un día fuera de la vigencia de las dietas lo dice y vuelve a hoy', async () => {
    // «Otro día»: hoy no puede ser DAY.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 10, 9, 0))
    const later = makeDiet('later', '2026-12-01', [slot('lunch', [option('Algo', [dishItem(dayData().dishes[0])])])])
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ diets: [later], dietsById: new Map([['later', later]]) }), error: null })
    setup()

    expect(await screen.findByText('Ninguna dieta cubre este día')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Importar dieta' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a hoy' })).toHaveAttribute('href', '/?vista=casa')
  })

  it('un día sin dieta con comidas apuntadas las enseña y deja corregirlas (issue 302)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 4, 9, 0))
    const logs = [{ userId: 'u1', status: 'eaten', awaySize: null, macros: { kcal: 640, protein: 40, carbs: 60, fat: 20 } }]
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({ diets: [], dietsById: new Map(), confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: logs as MealLog[] }] }),
      error: null,
    })
    setup()

    const card = (await screen.findByRole('heading', { name: /^Almuerzo · / })).closest('article') as HTMLElement
    expect(card).toHaveTextContent('640 kcal')
    expect(screen.getByText('Ninguna dieta cubre este día. Esto es lo que quedó apuntado.')).toBeInTheDocument()
    expect(screen.queryByText('Este día queda fuera de la vigencia de tus dietas.')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a hoy' })).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: 'Más acciones de esta comida' }))
    expect(await screen.findByRole('menuitem', { name: /Cambiar/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /Deshacer/ })).toBeInTheDocument()
  })

  it('si hoy ninguna dieta cubre el día, se ofrece importar la nueva', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 3, 9, 0))
    const later = makeDiet('later', '2026-12-01', [slot('lunch', [option('Algo', [dishItem(dayData().dishes[0])])])])
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ diets: [later], dietsById: new Map([['later', later]]) }), error: null })
    setup('/')

    expect(await screen.findByText('Ninguna dieta cubre este día', undefined, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Importar dieta' })).toBeInTheDocument()
  })

  it('otro día con menú ofrece volver a hoy en la cabecera', async () => {
    // «Otro día»: hoy no puede ser DAY.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 10, 9, 0))
    setup()

    await screen.findByText('Desayuno · 8:00')
    expect(screen.getByRole('link', { name: 'Volver a hoy' })).toHaveAttribute('href', '/?vista=casa')
  })

  describe('«Resolver las comidas pendientes del día»', () => {
    const eaten = ['u1', 'u2'].map((userId) => ({ userId, status: 'eaten', awaySize: null, macros: null }))
    const allDone = ['breakfast', 'lunch', 'snack', 'dinner'].map((meal) => ({ date: DAY, meal, missing: [], logs: eaten }))

    it('un día pasado con comidas por confirmar ofrece resolver ese día', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 10, 10, 9, 0))
      setup()

      const link = await screen.findByRole('link', { name: 'Resolver las comidas pendientes del día' })
      expect(link).toHaveAttribute('href', `/pendientes/varios-dias?desde=${DAY}&hasta=${DAY}&vista=casa`)
      // Ocupa todo el ancho, como el resto de bloques de «Hoy» (antes quedaba encogido a la izquierda).
      expect(link).toHaveClass('w-full')
      expect(link).not.toHaveClass('self-start')
    })

    it('con todo el día confirmado no aparece', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 10, 10, 9, 0))
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ confirmations: allDone as never }), error: null })
      setup()

      await screen.findByText('Desayuno · 8:00')
      expect(screen.queryByRole('link', { name: 'Resolver las comidas pendientes del día' })).not.toBeInTheDocument()
    })

    it('hoy no aparece, ni pasada la hora de la primera comida (mejora 91)', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 10, 3, 9, 0))
      setup('/')
      await screen.findByText('Desayuno · 8:00')
      expect(screen.queryByRole('link', { name: 'Resolver las comidas pendientes del día' })).not.toBeInTheDocument()
    })

    it('un día futuro no lo ofrece', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 10, 1, 9, 0))
      setup()

      await screen.findByText('Desayuno · 8:00')
      expect(screen.queryByRole('link', { name: 'Resolver las comidas pendientes del día' })).not.toBeInTheDocument()
    })
  })

  describe('comidas plegables', () => {
    const toggles = () =>
      [...document.querySelectorAll<HTMLElement>('article button[aria-expanded]:not([aria-haspopup])')].map((button) => [
        button.closest('article')?.id.replace(`meal-${DAY}-`, ''),
        button.getAttribute('aria-expanded'),
      ])
    const openOnes = () => toggles().filter(([, expanded]) => expanded === 'true').map(([meal]) => meal)

    it('hoy solo está desplegada la comida «Ahora»; las demás, plegadas con su plato', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 10, 3, 13, 0))
      setup('/')

      await screen.findByText('Desayuno · 8:00')
      expect(openOnes()).toEqual(['lunch'])
      const snack = document.getElementById(`meal-${DAY}-snack`) as HTMLElement
      expect(within(snack).getByRole('button', { name: /Merienda/ })).toHaveAttribute('aria-expanded', 'false')
      expect(within(snack).getByRole('heading')).toBeInTheDocument()
      expect(snack.querySelector('.text-quantity')).toBeNull()
    })

    it('la tarjeta «Ahora» conserva su anillo plegada', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 10, 3, 13, 0))
      setup('/')
      await screen.findByText('Desayuno · 8:00')
      const lunch = document.getElementById(`meal-${DAY}-lunch`) as HTMLElement

      await userEvent.click(within(lunch).getByRole('button', { name: /Plegar Almuerzo/ }))

      expect(lunch).toHaveAttribute('aria-current', 'time')
      expect(lunch).toHaveClass('shadow-ahora')
      expect(within(lunch).getByRole('button', { name: /Almuerzo/ })).toHaveAccessibleName(/Ahora/)
    })

    it('en otro día todas empiezan plegadas', async () => {
      setup()

      await screen.findByText('Desayuno · 8:00')
      expect(openOnes()).toEqual([])
      expect(toggles().length).toBeGreaterThan(1)
    })

    it('los restos por revisar son el último aviso y llevan a su apartado (issue 420)', async () => {
      const base = dayData()
      const ham = makeFood('f-jamon', 'Jamón cocido', 100, 20, 1, 2)
      mocks.fetchDayData.mockResolvedValue({ data: { ...base, foods: [...base.foods, ham] }, error: null })
      mocks.fetchStockScraps.mockResolvedValue({
        data: [{ itemId: 's9', foodId: ham.id, location: 'fridge', quantity: 20, taken: 200, since: '2026-11-01T10:00:00Z' }],
        error: null,
      })
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(`${DAY}T09:00:00`))
      setup('/')

      const row = await screen.findByRole('link', { name: /1 resto por revisar/ })
      expect(row).toHaveTextContent('Jamón cocido')
      expect(row).toHaveAttribute('href', expect.stringContaining('#pending-scraps'))
      vi.useRealTimers()
    })

    it('no pinta el día hasta tener los avisos, para que no empujen las comidas al llegar', async () => {
    let resolvePending: (value: unknown) => void = () => {}
    mocks.fetchPendingMeals.mockReturnValue(new Promise((resolve) => (resolvePending = resolve)))
    setup('/')

    await waitFor(() => expect(mocks.fetchPendingMeals).toHaveBeenCalled())
    expect(screen.queryByText('Desayuno · 8:00')).not.toBeInTheDocument()

    await act(async () => resolvePending({ data: [], error: null }))
    expect(await screen.findByText('Desayuno · 8:00')).toBeInTheDocument()
  })

  it('con «comida» en la dirección se abre esa y solo esa', async () => {
      setup(`/?dia=${DAY}&comida=snack`)

      await screen.findByText('Desayuno · 8:00')
      expect(openOnes()).toEqual(['snack'])
    })

    it('desplegar y plegar mantiene el foco en el mismo botón', async () => {
      const user = userEvent.setup()
      setup()
      await screen.findByText('Desayuno · 8:00')
      const card = document.getElementById(`meal-${DAY}-lunch`) as HTMLElement
      const header = within(card).getByRole('button', { name: /Almuerzo/ })
      expect(header).not.toHaveAttribute('aria-controls')

      await user.click(header)
      expect(card.querySelector('button[aria-expanded]')).toBe(header)
      expect(header).toHaveFocus()
      expect(header).toHaveAttribute('aria-expanded', 'true')
      expect(document.getElementById(header.getAttribute('aria-controls') ?? '')).not.toBeNull()
      const title = within(card).getByRole('heading', { name: 'Lentejas con pollo' })

      await user.click(header)
      expect(header).toHaveFocus()
      expect(header).toHaveAttribute('aria-expanded', 'false')
      // La cabecera es la misma: el título no se mueve ni se vuelve a montar.
      expect(within(card).getByRole('heading', { name: 'Lentejas con pollo' })).toBe(title)
    })

    it('si «Ahora» avanza, no se mueve lo que ya había: la nueva no se abre sola', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
      vi.setSystemTime(new Date(2026, 10, 3, 13, 0))
      setup('/')
      await screen.findByText('Desayuno · 8:00', undefined, { timeout: 3000 })

      act(() => {
        vi.setSystemTime(new Date(2026, 10, 3, 21, 0))
        vi.advanceTimersByTime(60_000)
      })

      expect(document.querySelector('[aria-current="time"]')).toHaveTextContent('Cena')
      expect(openOnes()).toEqual(['lunch'])
    })

    it('al cambiar de día se recalcula', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 10, 3, 13, 0))
      const router = setup('/')
      await screen.findByText('Desayuno · 8:00')
      expect(openOnes()).toEqual(['lunch'])

      await act(async () => {
        await router.navigate(`/?dia=${DAY}&comida=dinner`)
      })

      await vi.waitFor(() => expect(openOnes()).toEqual(['dinner']))
    })
  })

  it('«Ahora» avanza con el reloj sin recargar', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 10, 3, 13, 0))
    setup('/')
    await screen.findByText('Desayuno · 8:00', undefined, { timeout: 3000 })
    expect(document.querySelector('[aria-current="time"]')).toHaveTextContent('Almuerzo')

    act(() => {
      vi.setSystemTime(new Date(2026, 10, 3, 21, 0))
      vi.advanceTimersByTime(60_000)
    })

    expect(document.querySelector('[aria-current="time"]')).toHaveTextContent('Cena')
  })

  it('al volver a la pestaña se recalcula la hora', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 3, 13, 0))
    setup('/')
    await screen.findByText('Desayuno · 8:00', undefined, { timeout: 3000 })

    act(() => {
      vi.setSystemTime(new Date(2026, 10, 3, 21, 0))
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(document.querySelector('[aria-current="time"]')).toHaveTextContent('Cena')
  })

  it('al abrir hoy se desplaza hasta la comida «Ahora»', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 3, 13, 0))
    setup('/')

    await screen.findByText('Desayuno · 8:00', undefined, { timeout: 3000 })
    // El desplazamiento va en un efecto tras cargar el día: hay que esperarlo, no darlo por hecho al pintar.
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1))
    expect(scroll.mock.contexts[0]).toHaveTextContent('Almuerzo')
    expect(scroll.mock.calls[0][0]).toMatchObject({ block: 'start' })
  })

  it('espera al horario propio antes de desplazarse, y solo lo hace una vez', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    vi.useFakeTimers({ toFake: ['Date'] })
    // A las 17:00 con el horario por defecto toca la merienda; con el propio (almuerzo a las 16:00), el almuerzo.
    vi.setSystemTime(new Date(2026, 10, 3, 17, 0))
    let resolveTimes: (value: unknown) => void = () => {}
    mocks.fetchMealTimes.mockReturnValue(new Promise((resolve) => (resolveTimes = resolve)))
    const late = { ...DEFAULT_MEAL_TIME, lunch: '16:00' }
    setup('/')

    // Pasado el tope de espera sale el día, aún sin horario propio: solo se ha movido el esqueleto.
    await screen.findByText('Desayuno · 8:00', undefined, { timeout: 4000 })
    scroll.mockClear()

    await act(async () => resolveTimes({ data: { workday: late, weekend: late }, error: null }))
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1))
    expect(scroll.mock.contexts[0]).toHaveTextContent('Almuerzo')

    act(() => {
      vi.setSystemTime(new Date(2026, 10, 3, 21, 0))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('con «comida» en la dirección se desplaza a esa comida, también en un día pasado, y solo una vez', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    const router = setup(`/?dia=${DAY}&comida=snack`)

    await screen.findByText('Desayuno · 8:00')
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1))
    expect(scroll.mock.contexts[0]).toHaveTextContent('Merienda')

    await act(async () => {
      await router.navigate(`/?dia=${DAY}&comida=snack&x=1`)
    })
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('una comida desconocida en la dirección se ignora', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    setup(`/?dia=${DAY}&comida=cena-tardia`)

    await screen.findByText('Desayuno · 8:00')
    expect(scroll).not.toHaveBeenCalled()
  })

  it('otro día no se desplaza', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    setup()

    await screen.findByText('Desayuno · 8:00')
    expect(scroll).not.toHaveBeenCalled()
  })

  it('en carga lenta el esqueleto nace desplazado a la comida estimada y al llegar corrige', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    // 13:00: por hora toca el almuerzo (índice 2), también sin datos del día.
    vi.setSystemTime(new Date(2026, 10, 3, 13, 0))
    let resolveDay: (value: unknown) => void = () => {}
    mocks.fetchDayData.mockReturnValue(new Promise((resolve) => (resolveDay = resolve)))
    setup('/')

    await act(async () => vi.advanceTimersByTime(200))
    expect(scroll).toHaveBeenCalledTimes(1)
    expect((scroll.mock.contexts[0] as HTMLElement).dataset.skeletonMeal).toBe('2')

    await act(async () => resolveDay({ data: dayData(), error: null }))
    vi.useRealTimers()
    await screen.findByText('Desayuno · 8:00')
    expect(scroll).toHaveBeenCalledTimes(2)
    expect(scroll.mock.contexts[1]).toHaveTextContent('Almuerzo')
  })

  it('si la persona toca o hace scroll durante la carga, no se la arrastra', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 10, 3, 13, 0))
    let resolveDay: (value: unknown) => void = () => {}
    mocks.fetchDayData.mockReturnValue(new Promise((resolve) => (resolveDay = resolve)))
    setup('/')

    act(() => window.dispatchEvent(new Event('wheel')))
    await act(async () => vi.advanceTimersByTime(200))
    expect(scroll).not.toHaveBeenCalled()

    await act(async () => resolveDay({ data: dayData(), error: null }))
    vi.useRealTimers()
    await screen.findByText('Desayuno · 8:00')
    expect(scroll).not.toHaveBeenCalled()
  })

  it('si el cálculo del día lanza, muestra el error en vez de quedarse cargando', async () => {
    mocks.fetchDayData.mockRejectedValueOnce(new Error('red'))
    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido cargar el día.')
  })

  describe('confirmación de consumo', () => {
    const lunchLogs = [
      { userId: 'u1', status: 'eaten' as const, awaySize: null, macros: { kcal: 640, protein: 52, carbs: 70, fat: 20 } },
      { userId: 'u2', status: 'away' as const, awaySize: 'normal' as const, macros: { kcal: 500, protein: 40, carbs: 50, fat: 15 } },
    ]
    const confirmedLunch = (missing: Array<{ foodId: string | null; dishId: string | null; quantity: number }> = []) => ({
      data: dayData({ confirmations: [{ date: DAY, meal: 'lunch', missing, logs: lunchLogs }] }),
      error: null,
    })
    // «Hoy» es el día siguiente a DAY: el plazo de confirmación depende del reloj.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    })
    // La tarjeta del almuerzo, contraída o desplegada: el plato es un título solo al desplegarla.
    const lunchCard = () => screen.getByText('Lentejas con pollo').closest('article') as HTMLElement
    const lunchToggle = () => within(lunchCard()).getByRole('button', { name: /Almuerzo/ })
    const openMenu = (user: ReturnType<typeof userEvent.setup>) =>
      user.click(within(lunchCard()).getByRole('button', { name: /^Más acciones de/ }))
    const expandLunch = async (user: ReturnType<typeof userEvent.setup>) => user.click(lunchToggle())

    it('una comida pasada sin confirmar ofrece los enlaces a revisar, otra cosa y fuera, y saltarla', async () => {
      setup()
    await expandAll()
      await screen.findByText('Desayuno · 8:00')

      const card = within(lunchCard())
      expect(card.getByRole('link', { name: 'Hemos comido esto' })).toHaveAttribute('href', `/comida/${DAY}/lunch`)
      expect(card.getByRole('link', { name: 'Fuera' })).toHaveAttribute('href', `/comida/${DAY}/lunch?como=fuera`)
      expect(card.getByRole('link', { name: 'Otra cosa' })).toHaveAttribute('href', `/comida/${DAY}/lunch?como=otra`)
    })

    it('cada registro real ofrece «Cambiar» y «Deshacer» en el menú, con su persona', async () => {
      const allAte = lunchLogs.map((log) => ({ ...log, status: 'eaten' as const, awaySize: null }))
      mocks.fetchDayData.mockResolvedValue({
        data: dayData({ confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: allAte }] }),
        error: null,
      })
      setup()
      await expandAll()
      await screen.findByText('Desayuno · 8:00')

      const card = within(lunchCard())
      await openMenu(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
      expect(card.getByRole('menuitem', { name: 'Cambiar lo de Daniel' })).toHaveAttribute('href', `/comida/${DAY}/lunch?para=u1&editar=1`)
      expect(card.getByRole('menuitem', { name: 'Cambiar lo de Laura' })).toHaveAttribute('href', `/comida/${DAY}/lunch?para=u2&editar=1`)
    })

    it('cada persona sale con su estado y su «Deshacer»', async () => {
      const allAte = lunchLogs.map((log) => ({ ...log, status: 'eaten' as const, awaySize: null }))
      mocks.fetchDayData.mockResolvedValue({
        data: dayData({ confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: allAte }] }),
        error: null,
      })
      setup()
    await expandAll()
      await screen.findByText('Desayuno · 8:00')

      expect(within(lunchCard()).getAllByText(/comió/)).toHaveLength(2)
      await openMenu(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
      expect(within(lunchCard()).getByRole('menuitem', { name: 'Deshacer lo de Daniel' })).toBeInTheDocument()
      expect(within(lunchCard()).getByRole('menuitem', { name: 'Deshacer lo de Laura' })).toBeInTheDocument()
      expect(within(lunchCard()).queryByRole('link', { name: /^Confirmar/ })).not.toBeInTheDocument()
    })

    const onlyDaniel = (fromPot = false) => ({
      data: dayData({
        confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: [{ ...lunchLogs[0], ...(fromPot ? { fromPot } : {}) }] }],
      }),
      error: null,
    })

    it('con alguien por confirmar, plegada no se da por hecha y ofrece confirmar lo suyo', async () => {
      mocks.fetchDayData.mockResolvedValue(onlyDaniel())
      setup()
      await screen.findByText('Desayuno · 8:00')
      expect(lunchToggle().querySelector('.lucide-circle-check')).toBeNull()

      await expandAll()

      const card = within(lunchCard())
      expect(card.getByRole('link', { name: 'Confirmar lo de Laura' })).toHaveAttribute('href', `/comida/${DAY}/lunch?para=u2`)
      expect(card.queryByRole('link', { name: 'Hemos comido esto' })).not.toBeInTheDocument()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      await openMenu(user)
      await user.click(card.getByRole('menuitem', { name: 'Deshacer lo de Daniel' }))
      expect(await screen.findByText('Confirmación deshecha. Lo que salió vuelve al stock.')).toBeInTheDocument()
    })

    it('en una casa de una persona no ofrece deshacer un registro que no es suyo', async () => {
      const members = dayData().members.slice(0, 1)
      mocks.fetchDayData.mockResolvedValue({
        data: dayData({ members, confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: [] }] }),
        error: null,
      })
      setup()
      await screen.findByText('Desayuno · 8:00')
      await expandAll()

      expect(within(lunchCard()).queryByRole('button', { name: /^Deshacer/ })).not.toBeInTheDocument()
      expect(within(lunchCard()).getByRole('link', { name: 'Confirmar lo de Daniel' })).toBeInTheDocument()
    })

    it('pasado el plazo no ofrece confirmar lo que falta', async () => {
      vi.setSystemTime(new Date('2026-11-11T10:00:00'))
      mocks.fetchDayData.mockResolvedValue(onlyDaniel())
      setup(`/?dia=${DAY}`)
      await screen.findByText('Desayuno · 8:00')
      await expandAll()

      expect(within(lunchCard()).queryByRole('link', { name: /^Confirmar/ })).not.toBeInTheDocument()
    })

    it('si otra persona sigue siendo de la olla, avisa de que la olla no vuelve', async () => {
      const user = userEvent.setup()
      const logs = lunchLogs.map((log) => ({ ...log, status: 'eaten' as const, awaySize: null, fromPot: true }))
      mocks.fetchDayData.mockResolvedValue({
        data: dayData({ confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs }] }),
        error: null,
      })
      setup()
      await screen.findByText('Desayuno · 8:00')
      await expandLunch(user)

      await openMenu(user)
      await user.click(within(lunchCard()).getByRole('menuitem', { name: 'Deshacer lo de Laura' }))

      expect(
        await screen.findByText('Deshecho lo de Laura. Vuelve al stock lo que salió solo por su parte; lo compartido sigue fuera.'),
      ).toBeInTheDocument()
    })

    it('«Ahora» pasa a la siguiente comida cuando la actual ya está confirmada', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(`${DAY}T13:00:00`))
      mocks.fetchDayData.mockResolvedValue(confirmedLunch())
      setup(`/?dia=${DAY}`)
      await screen.findByText('Desayuno · 8:00')

      expect(lunchCard()).not.toHaveAttribute('aria-current')
      expect(lunchCard()).not.toHaveTextContent('Ahora')
    })

    it('hoy solo se ofrece desde 30 min antes de la hora de la comida', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(`${DAY}T13:59:00`))
      setup(`/?dia=${DAY}`)
      await screen.findByText('Desayuno · 8:00')
      expect(within(lunchCard()).queryByRole('link', { name: 'Hemos comido esto' })).not.toBeInTheDocument()
      act(() => {
        vi.setSystemTime(new Date(`${DAY}T14:01:00`))
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(await within(lunchCard()).findByRole('link', { name: 'Hemos comido esto' })).toBeInTheDocument()
    })

    it('la comida libre no se confirma', async () => {
      const diet = makeDiet('d1', '2026-10-26', [slot('lunch', [], { isFree: true })])
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ diets: [diet], dietsById: new Map([['d1', diet]]) }), error: null })
      setup()
      await screen.findByText('Comida libre')
      expect(screen.queryByRole('link', { name: 'Hemos comido esto' })).not.toBeInTheDocument()
    })

    describe('toda la casa fuera según el plan', () => {
      const away = ['u1', 'u2'].map((userId) => ({ date: DAY, meal: 'lunch' as const, userId }))
      const allOut = (extra: Parameters<typeof dayData>[0] = {}) => ({
        data: dayData({ plan: { personChoices: [], choices:[], away, batches: [] }, ...extra }),
        error: null,
      })
      beforeEach(() => mocks.fetchDayData.mockResolvedValue(allOut()))

      it('sale resuelta sola, con «Cambiar» en vez de «Deshacer»', async () => {
        setup()
        await screen.findByText('Desayuno · 8:00')
        // Plegada ya dice que estaban fuera (en «Mi día», solo lo mío) y el plato va tachado.
        expect(within(lunchCard()).getAllByText(/estaba planificado/)).toHaveLength(2)
        expect(within(lunchCard()).getByRole('heading')).toHaveClass('line-through')
        await expandAll()

        const card = within(lunchCard())
        expect(card.getAllByText(/estaba planificado/)).toHaveLength(2)
        await openMenu(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
        // El nombre accesible dice de qué comida es: puede haber varios «Cambiar» en el día.
        expect(card.getByRole('menuitem', { name: 'Cambiar cómo fue: almuerzo' })).toHaveAttribute('href', `/comida/${DAY}/lunch?como=fuera`)
        expect(card.queryByRole('menuitem', { name: /^Deshacer/ })).not.toBeInTheDocument()
        expect(card.queryByRole('link', { name: 'Hemos comido esto' })).not.toBeInTheDocument()
      })

      it('cuenta en las kcal comidas del resumen', async () => {
        setup()

        await screen.findByText('Desayuno · 8:00')
        expect(screen.getAllByText(/comido [1-9][\d.]* \/ [\d.]+ kcal/)).toHaveLength(2)
      })

      it('no es la comida «Ahora»', async () => {
        vi.setSystemTime(new Date(`${DAY}T14:30:00`))
        setup(`/?dia=${DAY}`)
        await screen.findByText('Desayuno · 8:00')

        expect(lunchCard()).not.toHaveAttribute('aria-current')
        expect(lunchCard()).toHaveTextContent('fuera · estaba planificado')
      })

      it('antes de su hora sigue sin resolver; al llegar, se resuelve sola', async () => {
        vi.setSystemTime(new Date(`${DAY}T13:59:00`))
        setup(`/?dia=${DAY}`)
        await screen.findByText('Desayuno · 8:00')
        expect(screen.queryByText(/estaba planificado/)).not.toBeInTheDocument()

        act(() => {
          vi.setSystemTime(new Date(`${DAY}T14:00:00`))
          document.dispatchEvent(new Event('visibilitychange'))
        })

        // Era la de «Ahora», así que sigue abierta y cambia en el sitio.
        expect(within(lunchCard()).getAllByText(/estaba planificado/)).toHaveLength(2)
      })

      it('con más de 7 días se ve, pero ya no se puede cambiar', async () => {
        vi.setSystemTime(new Date('2026-11-11T10:00:00'))
        setup()
        await expandAll()

        expect(within(lunchCard()).getAllByText(/estaba planificado/)).toHaveLength(2)
        // Sin nada que hacer (ni «Cambiar», ni «Deshacer», ni ficha), tampoco hay «⋯».
        expect(within(lunchCard()).queryByRole('button', { name: /^Más acciones de/ })).not.toBeInTheDocument()
      })

      it('una confirmación real manda sobre la derivada', async () => {
        mocks.fetchDayData.mockResolvedValue(
          allOut({ confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: lunchLogs }] }),
        )
        setup()
        await expandAll()

        const card = within(lunchCard())
        await openMenu(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
        expect(card.getByRole('menuitem', { name: 'Deshacer lo de Daniel' })).toBeInTheDocument()
        expect(card.queryByText(/estaba planificado/)).not.toBeInTheDocument()
      })
    })

    describe('día sin plan (mejora 104)', () => {
      const meals = ['breakfast', 'lunch', 'snack', 'dinner'] as const
      const noPlanData = (userIds: string[]) => ({
        data: dayData({
          plan: {
            personChoices: [],
            choices: [],
            away: userIds.flatMap((userId) => meals.map((meal) => ({ date: DAY, meal, userId }))),
            batches: [],
          },
        }),
        error: null,
      })
      const lunch = () => screen.getByText(/Almuerzo · /).closest('article') as HTMLElement

      it('en «Mi día» las tarjetas van vacías, sin plato ni derivado, con las tres opciones y la salida al plan', async () => {
        mocks.fetchDayData.mockResolvedValue(noPlanData(['u1']))
        setup(`/?dia=${DAY}`, 'mia')
        await expandAll()

        expect(screen.getAllByText('Día sin plan').length).toBeGreaterThan(0)
        const card = within(lunch())
        expect(card.getByRole('heading', { name: 'Sin plan' })).toBeInTheDocument()
        expect(card.queryByText('Lentejas con pollo')).not.toBeInTheDocument()
        expect(card.queryByText(/estaba planificado/)).not.toBeInTheDocument()
        expect(card.queryByText('Fuera')).not.toBeInTheDocument()
        expect(card.queryByRole('link', { name: 'He comido esto' })).not.toBeInTheDocument()
        expect(card.getByRole('link', { name: 'Comí otra cosa' })).toHaveAttribute(
          'href',
          `/comida/${DAY}/lunch?como=otra&para=yo`,
        )
        expect(card.getByRole('link', { name: 'Comí fuera' })).toHaveAttribute(
          'href',
          `/comida/${DAY}/lunch?como=fuera&para=yo`,
        )
        expect(card.getByRole('button', { name: 'Me la salté' })).toBeInTheDocument()
        expect(card.getByRole('link', { name: 'Al final comí lo del plan' })).toHaveAttribute(
          'href',
          `/comida/${DAY}/lunch?como=plan&para=yo`,
        )
        // Sin registrar no cuenta nada en el resumen.
        expect(screen.getByText(/comido 0 \//)).toBeInTheDocument()
      })

      it('en «Casa» mixto quien conserva el plan lo sigue viendo y las opciones van por persona', async () => {
        mocks.fetchDayData.mockResolvedValue(noPlanData(['u1']))
        setup()
        await expandAll()

        expect(screen.getAllByText(/Día sin plan/).some((el) => el.textContent?.includes('Daniel'))).toBe(true)
        const card = within(lunch())
        expect(card.getByRole('heading', { name: 'Lentejas con pollo' })).toBeInTheDocument()
        expect(within(card.getByRole('group', { name: 'Daniel' })).getByText('sin plan')).toBeInTheDocument()
        expect(card.queryByText('Come fuera')).not.toBeInTheDocument()
        expect(card.queryByRole('link', { name: 'Hemos comido esto' })).not.toBeInTheDocument()
        expect(card.getByRole('link', { name: 'Confirmar lo de Laura' })).toHaveAttribute(
          'href',
          `/comida/${DAY}/lunch?para=u2`,
        )
        expect(card.getByRole('link', { name: 'Comió otra cosa · Daniel' })).toHaveAttribute(
          'href',
          `/comida/${DAY}/lunch?como=otra&para=u1`,
        )
        expect(card.getByRole('link', { name: 'Comió fuera · Daniel' })).toHaveAttribute(
          'href',
          `/comida/${DAY}/lunch?como=fuera&para=u1`,
        )
        expect(card.getByRole('button', { name: 'Se la saltó · Daniel' })).toBeInTheDocument()
        expect(card.getByRole('link', { name: 'Al final comió lo del plan · Daniel' })).toHaveAttribute(
          'href',
          `/comida/${DAY}/lunch?como=plan&para=u1`,
        )
      })

      it('en «Casa» con las dos sin plan las opciones van en plural y no hay plato', async () => {
        mocks.fetchDayData.mockResolvedValue(noPlanData(['u1', 'u2']))
        setup()
        await expandAll()

        const card = within(lunch())
        expect(card.queryByText('Lentejas con pollo')).not.toBeInTheDocument()
        expect(card.getByRole('link', { name: 'Comimos otra cosa' })).toHaveAttribute(
          'href',
          `/comida/${DAY}/lunch?como=otra`,
        )
        expect(card.getByRole('link', { name: 'Comimos fuera' })).toHaveAttribute(
          'href',
          `/comida/${DAY}/lunch?como=fuera`,
        )
        expect(card.getByRole('button', { name: 'Nos la saltamos' })).toBeInTheDocument()
        expect(card.getByRole('link', { name: 'Al final comimos lo del plan' })).toHaveAttribute(
          'href',
          `/comida/${DAY}/lunch?como=plan`,
        )
        expect(screen.getAllByText(/comido 0 \//)).toHaveLength(2)
      })
    })

    it('la tarjeta confirmada enseña el estado de cada uno y no ofrece confirmar', async () => {
      mocks.fetchDayData.mockResolvedValue(confirmedLunch())
      setup()
    await expandAll()
      await screen.findByText('Desayuno · 8:00')

      expect(within(lunchCard()).getByText(/comió/)).toBeInTheDocument()
      expect(within(lunchCard()).getByText('fuera (normal)')).toBeInTheDocument()
      expect(within(lunchCard()).queryByRole('link', { name: 'Hemos comido esto' })).not.toBeInTheDocument()
    })

    it('la confirmada empieza plegada: hora, plato y check, sin Deshacer ni ficha', async () => {
      mocks.fetchDayData.mockResolvedValue(confirmedLunch())
      setup()
      await screen.findByText('Desayuno · 8:00')

      expect(lunchToggle()).toHaveAttribute('aria-expanded', 'false')
      expect(lunchToggle()).toHaveAccessibleName('Almuerzo · 14:30 Lentejas con pollo')
      expect(within(lunchCard()).getAllByRole('listitem')).toHaveLength(2)
      expect(within(lunchCard()).queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
      expect(within(lunchCard()).queryByText(/Falt(ó|aron)/)).not.toBeInTheDocument()
    })

    it('una comida «Sin registrar» plegada lleva el icono de rayas y la etiqueta, no el check', async () => {
      const logs = lunchLogs.map((log) => ({ ...log, status: 'unrecorded' as const, awaySize: null, macros: null }))
      mocks.fetchDayData.mockResolvedValue({
        data: dayData({ confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs }] }),
        error: null,
      })
      setup()
      await screen.findByText('Desayuno · 8:00')

      expect(lunchCard()).toHaveTextContent('sin registrar')
      expect(lunchCard().querySelectorAll('.lucide-circle-dashed')).toHaveLength(2)
      expect(lunchCard().querySelector('.lucide-circle-check')).toBeNull()
    })

    it.each([
      ['away', 'fuera (normal)', 'No sale del stock'],
      ['unrecorded', 'sin registrar', 'No cuenta en el día'],
    ] as const)('si nadie la comió (%s), la tarjeta queda terminada: tinte, sin sombra, plato tachado y «⋯»', async (status, row, note) => {
      const user = userEvent.setup()
      const logs = lunchLogs.map((log) => ({ ...log, status, awaySize: status === 'away' ? ('normal' as const) : null, macros: null }))
      mocks.fetchDayData.mockResolvedValue({
        data: dayData({ confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs }] }),
        error: null,
      })
      setup()
      await screen.findByText('Desayuno · 8:00')

      expect(lunchCard()).toHaveClass('bg-secondary', 'shadow-none')
      expect(within(lunchCard()).getAllByText(row)).toHaveLength(2)
      // «No sale del stock» solo dentro del panel abierto.
      expect(within(lunchCard()).queryByText(note)).not.toBeInTheDocument()
      expect(within(lunchCard()).getByRole('heading', { name: 'Lentejas con pollo' })).toHaveClass('line-through')

      // Desplegada, cada fila pasa a ser el panel de esa persona, con un único «⋯».
      await expandLunch(user)
      expect(within(lunchCard()).queryByRole('listitem')).not.toBeInTheDocument()
      expect(within(lunchCard()).getAllByRole('group')).toHaveLength(2)
      expect(within(lunchCard()).getAllByText(row)).toHaveLength(2)
      expect(within(lunchCard()).getAllByText(note)).toHaveLength(2)
      expect(within(lunchCard()).getAllByRole('button', { name: /^Más acciones de/ })).toHaveLength(1)
      // Sin comer el plato no se enseña el plan (gramos, «Por persona…», avisos de stock) ni «Ver ficha».
      expect(lunchCard().querySelector('.text-quantity')).toBeNull()
      expect(within(lunchCard()).queryByRole('link', { name: 'Ver ficha' })).not.toBeInTheDocument()
      expect(within(lunchCard()).queryByRole('status')).not.toBeInTheDocument()
      await openMenu(user)
      expect(within(lunchCard()).queryByRole('menuitem', { name: 'Ver ficha' })).not.toBeInTheDocument()
      await user.click(within(lunchCard()).getByRole('menuitem', { name: 'Deshacer lo de Daniel' }))
      expect(mocks.undoMealConfirmation).toHaveBeenCalledWith('h1', DAY, 'lunch', 'u1')
    })

    it('confirmada, quien estaba fuera según el plan no repite «Come fuera» en su panel', async () => {
      const user = userEvent.setup()
      const data = dayData({
        plan: { personChoices: [], choices: [], away: [{ date: DAY, meal: 'lunch', userId: 'u2' }], batches: [] },
        confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: [lunchLogs[0]] }],
      })
      mocks.fetchDayData.mockResolvedValue({ data, error: null })
      setup()
      await screen.findByText('Desayuno · 8:00')

      await expandLunch(user)
      const card = within(lunchCard())
      expect(card.queryByText('Come fuera')).not.toBeInTheDocument()
      expect(card.getByText('No sale del stock')).toBeInTheDocument()
    })

    it('en «Casa», si solo uno comió fuera, su panel cuenta lo ocurrido y no el plan', async () => {
      const user = userEvent.setup()
      mocks.fetchDayData.mockResolvedValue(confirmedLunch())
      setup()
      await screen.findByText('Desayuno · 8:00')

      await expandLunch(user)
      const card = within(lunchCard())
      // Qué hizo lo dice su fila; el panel, solo lo que supone.
      expect(card.getByText('No sale del stock')).toBeInTheDocument()
      expect(card.queryByText(/Comió fuera ·/)).not.toBeInTheDocument()
      // Solo quien comió conserva sus gramos (Pechuga y Lentejas de Daniel).
      expect(lunchCard().querySelectorAll('.text-quantity')).toHaveLength(2)
    })

    it.each([
      ['apuntada', false, 'fuera (normal)'],
      ['resuelta sola', true, 'fuera · estaba planificado'],
    ])('una libre fuera %s se ve terminada, con una fila por persona', async (_case, auto, row) => {
      const diet = makeDiet('d1', '2026-10-26', [slot('lunch', [], { isFree: true })])
      const logs = lunchLogs.map((log) => ({ ...log, status: 'away' as const, auto, awaySize: auto ? null : ('normal' as const) })) as MealLog[]
      mocks.fetchDayData.mockResolvedValue({
        data: dayData({ diets: [diet], dietsById: new Map([['d1', diet]]), confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs }] }),
        error: null,
      })
      setup()

      const card = (await screen.findByText('Comida libre')).closest('article') as HTMLElement
      expect(within(card).getAllByText(row)).toHaveLength(2)
      expect(card).toHaveClass('bg-secondary')
      expect(within(card).getByRole('heading')).not.toHaveClass('line-through')
    })

    it('tocarla la despliega y otra vez la pliega; el menú sigue a mano', async () => {
      const user = userEvent.setup()
      mocks.fetchDayData.mockResolvedValue(confirmedLunch())
      setup()
      await screen.findByText('Desayuno · 8:00')

      await expandLunch(user)
      const toggle = within(lunchCard()).getByRole('button', { name: /Plegar Almuerzo/ })
      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')).not.toBeNull()
      await openMenu(user)
      expect(within(lunchCard()).getByRole('menuitem', { name: 'Deshacer lo de Daniel' })).toBeInTheDocument()

      await user.click(toggle)
      expect(lunchToggle()).toHaveAttribute('aria-expanded', 'false')
    })

    it('con varias faltas, la etiqueta cuenta cuántas', async () => {
      mocks.fetchDayData.mockResolvedValue(
        confirmedLunch([
          { foodId: FOODS.zanahoria.id, dishId: null, quantity: 30 },
          { foodId: FOODS.salmon.id, dishId: null, quantity: 100 },
        ]),
      )
      setup()
      await screen.findByText('Desayuno · 8:00')

      expect(within(lunchCard()).getByText('Faltaron 2 cosas')).toBeInTheDocument()
    })

    it('contraer y desplegar mantiene el foco en el mismo botón de cabecera', async () => {
      const user = userEvent.setup()
      mocks.fetchDayData.mockResolvedValue(confirmedLunch([{ foodId: FOODS.zanahoria.id, dishId: null, quantity: 30 }]))
      setup()
      await screen.findByText('Desayuno · 8:00')
      const header = lunchToggle()
      expect(header).not.toHaveAttribute('aria-controls')

      await user.click(header)
      expect(lunchCard().querySelector('button[aria-expanded]')).toBe(header)
      expect(header).toHaveAttribute('aria-expanded', 'true')
      expect(header).toHaveFocus()
      expect(document.getElementById(header.getAttribute('aria-controls') ?? '')).not.toBeNull()

      await user.click(header)
      expect(header).toHaveAttribute('aria-expanded', 'false')
      expect(header).toHaveFocus()
      expect(header).not.toHaveAttribute('aria-controls')
    })

    it('si faltó algo al confirmar, la fila contraída lo señala', async () => {
      mocks.fetchDayData.mockResolvedValue(confirmedLunch([{ foodId: FOODS.zanahoria.id, dishId: null, quantity: 30 }]))
      setup()
      await screen.findByText('Desayuno · 8:00')

      expect(within(lunchCard()).getByText('Faltó zanahoria')).toBeInTheDocument()
      expect(screen.queryByText(/Faltaban 30 g/)).not.toBeInTheDocument()
    })

    it('la etiqueta de lo que faltó va bajo el título y no a su lado (un título largo no se aprieta)', async () => {
      // Solo una persona confirmó: la tarjeta no lleva sello y la etiqueta salía a la derecha del título.
      mocks.fetchDayData.mockResolvedValue({
        data: dayData({
          confirmations: [
            {
              date: DAY,
              meal: 'lunch',
              missing: [{ foodId: FOODS.zanahoria.id, dishId: null, quantity: 30 }],
              logs: lunchLogs.slice(0, 1),
            },
          ],
        }),
        error: null,
      })
      setup()
      await screen.findByText('Desayuno · 8:00')

      const badge = within(lunchCard()).getByText('Faltó zanahoria').closest('[data-slot="badge"]')
      expect(badge?.previousElementSibling).toBe(within(lunchCard()).getByRole('heading'))
    })

    it('todos fuera de casa: la fila dice «Fuera de casa»', async () => {
      const allAway = lunchLogs.map((log) => ({ ...log, status: 'away' as const, awaySize: 'light' as const }))
      mocks.fetchDayData.mockResolvedValue({
        data: dayData({ confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: allAway }] }),
        error: null,
      })
      setup()
      await expandAll()
      expect(lunchCard()).toHaveTextContent('fuera (ligera)')
    })

    it('Deshacer no pregunta: llama al wrapper, avisa y recarga el día', async () => {
      const user = userEvent.setup()
      mocks.fetchDayData.mockResolvedValue(confirmedLunch())
      setup()
      await screen.findByText('Desayuno · 8:00')
      await expandLunch(user)
      const calls = mocks.fetchDayData.mock.calls.length

      await openMenu(user)
      await user.click(within(lunchCard()).getByRole('menuitem', { name: 'Deshacer lo de Laura' }))

      expect(mocks.undoMealConfirmation).toHaveBeenCalledWith('h1', DAY, 'lunch', 'u2')
      // Laura comió fuera: nada salió del stock.
      expect(await screen.findByText('Deshecho lo de Laura.')).toBeInTheDocument()
      await vi.waitFor(() => expect(mocks.fetchDayData.mock.calls.length).toBeGreaterThan(calls))
    })

    it('si deshacer falla, enseña el error', async () => {
      const user = userEvent.setup()
      mocks.undoMealConfirmation.mockResolvedValue({
        data: null,
        error: { message: 'Algo de lo que salió o se guardó ya ha cambiado en el stock: corrígelo desde Stock.' },
      })
      mocks.fetchDayData.mockResolvedValue(confirmedLunch())
      setup()
      await screen.findByText('Desayuno · 8:00')
      await expandLunch(user)
      await openMenu(user)
      await user.click(within(lunchCard()).getByRole('menuitem', { name: 'Deshacer lo de Daniel' }))
      expect(await within(lunchCard()).findByRole('alert')).toHaveTextContent(/ya ha cambiado en el stock/)
    })

    it('avisa de lo que faltaba al confirmar', async () => {
      const user = userEvent.setup()
      mocks.fetchDayData.mockResolvedValue(confirmedLunch([{ foodId: FOODS.zanahoria.id, dishId: null, quantity: 30 }]))
      setup()
      await screen.findByText('Desayuno · 8:00')
      await expandLunch(user)
      expect(screen.getByText('Faltaban 30 g de zanahoria al confirmar.')).toBeInTheDocument()
    })

    it('el resumen suma lo comido por persona', async () => {
      mocks.fetchDayData.mockResolvedValue(confirmedLunch())
      setup()
      await screen.findByText('Desayuno · 8:00')
      expect(screen.getByText(/comido 640 \/ [\d.]+ kcal/)).toBeInTheDocument()
      expect(screen.getByText(/comido 500 \/ [\d.]+ kcal/)).toBeInTheDocument()
    })

    it('hoy lista las comidas pendientes de días anteriores', async () => {
      const iso = (date: Date) =>
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      const today = new Date()
      const yesterday = new Date(today.getTime() - 86_400_000)
      mocks.fetchPendingMeals.mockResolvedValue({
        data: [
          { date: iso(yesterday), meal: 'dinner', userIds: ['u1', 'u2'] },
          { date: '2026-01-05', meal: 'lunch', userIds: ['u1', 'u2'] },
        ],
        error: null,
      })
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles: PROTEIN_SHORT_PROFILES }), error: null })
      setup(`/?dia=${iso(today)}`)

      const row = await screen.findByRole('link', { name: '2 comidas por confirmar De días anteriores' })
      expect(row).toHaveAttribute('href', '/pendientes?vista=casa#pending-meals')
      expect(screen.getByRole('link', { name: /^Te falta proteína/ })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /^Falta proteína a Laura/ })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Ayer · cena' })).not.toBeInTheDocument()
    })

    it('hoy los avisos de la dieta van en la lista de avisos y no como bloques bajo las kcal', async () => {
      const now = new Date()
      const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles: PROTEIN_SHORT_PROFILES }), error: null })
      setup(`/?dia=${iso}`)

      const list = await screen.findByRole('region', { name: 'Avisos de hoy' })
      const mine = within(list).getByRole('link', { name: /^Te falta proteína Te faltan \d+ g hoy$/ })
      expect(mine).toHaveAttribute('href', '/pendientes?vista=casa#pending-warnings')
      expect(within(list).getByRole('link', { name: /^Falta proteína a Laura Le faltan \d+ g hoy$/ })).toBeInTheDocument()
      expect(screen.queryByText(/de proteína hoy/)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Falta proteína/ })).not.toBeInTheDocument()
    })

    it('sin dieta para hoy sigue avisando de lo pendiente de días anteriores', async () => {
      mocks.fetchPendingMeals.mockResolvedValue({ data: [{ date: '2026-01-05', meal: 'lunch', userIds: ['u1'] }], error: null })
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ diets: [], dietsById: new Map() }), error: null })
      setup('/')

      expect(await screen.findByRole('link', { name: /^1 comida por confirmar/ })).toBeInTheDocument()
      expect(screen.getByText('Aún no hay dieta para este día')).toBeInTheDocument()
    })

    it('sin pendientes no sale la fila', async () => {
      const now = new Date()
      setup(`/?dia=${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`)
      await screen.findByText('Desayuno · 8:00')
      await vi.waitFor(() => expect(mocks.fetchPendingMeals).toHaveBeenCalled())
      expect(screen.queryByRole('link', { name: /por confirmar/ })).not.toBeInTheDocument()
    })

    it('otro día no enseña ni carga las pendientes', async () => {
      mocks.fetchPendingMeals.mockResolvedValue({ data: [{ date: '2026-01-05', meal: 'lunch', userIds: ['u1', 'u2'] }], error: null })
      setup()
      await screen.findByText('Desayuno · 8:00')
      expect(screen.queryByText(/por confirmar/)).not.toBeInTheDocument()
      expect(mocks.fetchPendingMeals).not.toHaveBeenCalled()
    })
  })

  describe('recordatorio de descongelar', () => {
    const TOMORROW = '2026-11-04'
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
    const dinnerTomorrow = [{ date: TOMORROW, meal: 'dinner', foodIds: [FOODS.salmon.id], dishIds: [], dinerIds: ['u1'], foodGrams: {} }]
    const at = (hours: number) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 10, 3, hours, 0))
    }
    const withStock = (...stock: ReturnType<typeof frozen>[]) =>
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock }), error: null })
    const settled = async () => {
      await screen.findByText('Desayuno · 8:00', undefined, { timeout: 3000 })
      await vi.waitFor(() => expect(mocks.fetchNotificationSettings).toHaveBeenCalled())
    }

    beforeEach(() => mocks.fetchMealNeeds.mockResolvedValue({ data: dinnerTomorrow, error: null }))

    it('desde la hora del aviso enseña lo de mañana que solo está en el congelador', async () => {
      at(21)
      withStock(frozen('s1'))
      setup('/')

      const row = await screen.findByRole('link', { name: /Descongela salmón/ }, { timeout: 3000 })
      expect(row).toHaveAttribute('href', '/pendientes?vista=casa#pending-thaw')
      expect(mocks.fetchMealNeeds).toHaveBeenCalledWith('h1', DAY, TOMORROW)
    })

    it('no recuerda descongelar para una comida de hoy cuya hora ya pasó', async () => {
      at(18)
      mocks.fetchMealNeeds.mockResolvedValue({ data: [{ ...dinnerTomorrow[0], date: DAY, meal: 'lunch' }], error: null })
      withStock(frozen('s1'))
      setup('/')

      await settled()
      expect(screen.queryByRole('link', { name: /Descongela/ })).not.toBeInTheDocument()
    })

    it('no recuerda descongelar para una comida de hoy ya confirmada', async () => {
      at(9)
      mocks.fetchMealNeeds.mockResolvedValue({ data: [{ ...dinnerTomorrow[0], date: DAY, meal: 'lunch' }], error: null })
      mocks.fetchDayData.mockResolvedValue({
        data: dayData({
          stock: [frozen('s1')],
          confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: [] }],
        }),
        error: null,
      })
      setup('/')

      await settled()
      expect(screen.queryByRole('link', { name: /Descongela/ })).not.toBeInTheDocument()
    })

    it('antes de la hora del aviso no enseña lo de mañana', async () => {
      at(20)
      withStock(frozen('s1'))
      setup('/')

      await settled()
      expect(screen.queryByRole('link', { name: /Descongela/ })).not.toBeInTheDocument()
    })

    it('lo de hoy sale a cualquier hora, con otro título', async () => {
      at(9)
      mocks.fetchMealNeeds.mockResolvedValue({ data: [{ ...dinnerTomorrow[0], date: DAY, meal: 'lunch' }], error: null })
      withStock(frozen('s1'))
      setup('/')

      expect(await screen.findByRole('link', { name: /Descongela salmón/ }, { timeout: 3000 })).toBeInTheDocument()
    })

    it('si también hay en la nevera, no hay nada que recordar', async () => {
      at(21)
      withStock(frozen('s1'), frozen('s2', { location: 'fridge' }))
      setup('/')

      await settled()
      expect(screen.queryByRole('link', { name: /Descongela/ })).not.toBeInTheDocument()
    })

    it('con los avisos de descongelar desactivados no enseña nada', async () => {
      at(21)
      mocks.fetchNotificationSettings.mockResolvedValue({
        data: { ...DEFAULT_NOTIFICATION_SETTINGS, thawEnabled: false },
        error: null,
      })
      withStock(frozen('s1'))
      setup('/')

      await settled()
      expect(screen.queryByRole('link', { name: /Descongela/ })).not.toBeInTheDocument()
    })

    it('respeta la hora de aviso de las preferencias', async () => {
      at(19)
      mocks.fetchNotificationSettings.mockResolvedValue({
        data: { ...DEFAULT_NOTIFICATION_SETTINGS, thawTime: '18:30' },
        error: null,
      })
      withStock(frozen('s1'))
      setup('/')

      expect(await screen.findByRole('link', { name: /Descongela salmón/ }, { timeout: 3000 })).toBeInTheDocument()
    })

    it('si no se pueden cargar las necesidades, no enseña nada ni error', async () => {
      at(21)
      mocks.fetchMealNeeds.mockResolvedValue({ data: null, error: { message: 'x' } })
      withStock(frozen('s1'))
      setup('/')

      await settled()
      expect(screen.queryByRole('link', { name: /Descongela/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('otro día no lo carga ni lo enseña', async () => {
      withStock(frozen('s1'))
      setup()

      await screen.findByText('Desayuno · 8:00')
      expect(mocks.fetchMealNeeds).not.toHaveBeenCalled()
      expect(screen.queryByRole('link', { name: /Descongela/ })).not.toBeInTheDocument()
    })
  })
  describe('comida puntual (issue 448)', () => {
    const snackTime = (confirmedAt: string | null): ExtraMeal => ({
      id: 'e1',
      date: DAY,
      time: '12:00',
      name: 'Yogur con nueces',
      away: false,
      createdBy: 'u1',
      people: [
        {
          userId: 'u1',
          source: 'foods',
          items: [{ foodId: FOODS.pollo.id, grams: 150 }],
          macros: { kcal: 165, protein: 31, carbs: 0, fat: 3.6 },
          estimate: null,
          missing: [],
          confirmedAt,
        },
      ],
    })
    const withExtra = (confirmedAt: string | null = null, more: Parameters<typeof dayData>[0] = {}) =>
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ extraMeals: [snackTime(confirmedAt)], ...more }), error: null })
    const extraArticle = () => screen.getByText('Yogur con nueces').closest('article')!

    const clock = (hours: number, minutes = 0) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(`${DAY}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`))
    }

    it('con una puntual en «Ahora» se va a ella y la comida siguiente no sale desplegada', async () => {
      const scroll = vi.fn()
      Element.prototype.scrollIntoView = scroll
      clock(12, 0)
      withExtra()
      setup('/', 'mia')

      await screen.findByText('Desayuno · 8:00', undefined, { timeout: 3000 })
      await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1))
      expect(scroll.mock.contexts[0]).toHaveTextContent('Yogur con nueces')
      expect(extraArticle()).toHaveAttribute('aria-current', 'time')
      expect(document.querySelectorAll('article [aria-expanded="true"]')).toHaveLength(1)
      expect(extraArticle().querySelector('[aria-expanded="true"]')).not.toBeNull()
    })

    it.each([
      ['lenta', true],
      ['rápida', false],
    ])('con todo confirmado y carga %s acaba arriba', async (_, slow) => {
      const scroll = vi.fn()
      Element.prototype.scrollIntoView = scroll
      const top = vi.fn()
      window.scrollTo = top
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
      vi.setSystemTime(new Date(`${DAY}T13:00:00`))
      const log = { userId: 'u1', status: 'eaten' as const, awaySize: null, macros: null }
      const meals = ['breakfast', 'mid_morning', 'lunch', 'snack', 'dinner'] as const
      const data = dayData({ confirmations: meals.map((meal) => ({ date: DAY, meal, missing: [], logs: [log] })) })
      let resolveDay: (value: unknown) => void = () => {}
      mocks.fetchDayData.mockReturnValue(new Promise((resolve) => (resolveDay = resolve)))
      setup('/', 'mia')

      if (slow) await act(async () => vi.advanceTimersByTime(200))
      await act(async () => resolveDay({ data, error: null }))
      vi.useRealTimers()
      await screen.findByText('Desayuno · 8:00')
      expect(scroll).toHaveBeenCalledTimes(slow ? 1 : 0)
      if (slow) expect(top).toHaveBeenCalledWith({ top: 0, behavior: 'auto' })
      else expect(top).not.toHaveBeenCalled()
    })

    it('al confirmar cae la tapa, las barras suben después y el aviso trae «Deshacer»', async () => {
      clock(12, 0)
      let done: string | null = null
      mocks.fetchDayData.mockImplementation(async () => ({ data: dayData({ extraMeals: [snackTime(done)] }), error: null }))
      mocks.confirmExtraMeal.mockImplementation(async () => {
        done = `${DAY}T12:00:00Z`
        return { data: [], error: null }
      })
      mocks.undoExtraMeal.mockImplementation(async () => {
        done = null
        return { data: null, error: null }
      })
      setup(`/?dia=${DAY}`, 'mia')
      await screen.findByText('Yogur con nueces', undefined, { timeout: 3000 })
      // Nace desplegada por ser «Ahora»: se pliega para usar las fichas.
      await userEvent.click(within(extraArticle()).getByRole('button', { name: /^Plegar Puntual/ }))
      const eaten = () => screen.getByText(/^comido /).textContent
      const before = eaten()

      await userEvent.click(within(extraArticle()).getByRole('button', { name: 'Comido' }))
      expect(extraArticle()).toHaveAttribute('data-celebrating', 'cover')
      expect(extraArticle().querySelector('[data-confirm-lid]')).not.toBeNull()
      // Los datos ya han llegado, pero las barras esperan a la tapa.
      expect(eaten()).toBe(before)

      await waitFor(() => expect(eaten()).not.toBe(before), { timeout: 2000 })
      expect(await screen.findByText('Apuntada. Sale del stock.')).toBeInTheDocument()
      await waitFor(() => expect(extraArticle().querySelector('[data-confirm-lid]')).toBeNull(), { timeout: 2000 })

      await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
      expect(mocks.undoExtraMeal).toHaveBeenCalledWith('h1', 'e1', 'u1')
      expect(await within(extraArticle()).findByRole('button', { name: 'Comido' })).toBeInTheDocument()
      await waitFor(() => expect(eaten()).toBe(before))
    })

    it('tocar la cabecera corta el gesto y deja el estado final', async () => {
      clock(12, 0)
      withExtra()
      mocks.confirmExtraMeal.mockResolvedValue({ data: [], error: null })
      setup(`/?dia=${DAY}`, 'mia')
      await screen.findByText('Yogur con nueces', undefined, { timeout: 3000 })
      const header = within(extraArticle()).getByRole('button', { name: /^Plegar Puntual/ })
      await userEvent.click(header)
      await userEvent.click(within(extraArticle()).getByRole('button', { name: 'Comido' }))
      await userEvent.click(within(extraArticle()).getByRole('button', { name: /Yogur con nueces/ }))

      expect(extraArticle().querySelector('[data-confirm-lid]')).toBeNull()
      expect(within(extraArticle()).getByRole('button', { name: /Yogur con nueces/ })).toHaveAttribute('aria-expanded', 'false')
      expect(screen.getByText('Apuntada. Sale del stock.')).toBeInTheDocument()
    })

    it('si falla no hay gesto y el error sale en la tarjeta', async () => {
      clock(12, 0)
      withExtra()
      mocks.confirmExtraMeal.mockResolvedValue({ data: null, error: { message: 'Sin conexión' } })
      setup(`/?dia=${DAY}`, 'mia')
      await screen.findByText('Yogur con nueces', undefined, { timeout: 3000 })
      await userEvent.click(within(extraArticle()).getByRole('button', { name: 'He comido esto' }))

      expect(within(extraArticle()).getByRole('alert')).toHaveTextContent('Sin conexión')
      expect(extraArticle().querySelector('[data-confirm-lid]')).toBeNull()
    })
  })
})

describe('TodayPage con una fecha inválida en el enlace', () => {
  it('lo dice y enseña hoy', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: null, error: null })
    setup('/?dia=2026-13-40', 'mia')

    expect(await screen.findByText('La fecha del enlace no es válida. Se muestra hoy.')).toBeInTheDocument()
  })
})

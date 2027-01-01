import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ALREADY_CONFIRMED } from '@/lib/catalogErrors'
import { buildDayView } from '@/lib/dayView'
import { choose, chooseAll, chooseSize, chosen, expandStock, openCards, openStock } from '@/test/confirmChoice'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, LENTEJAS_CON_POLLO, SALMON_CON_PATATA, dishItem, option } from '@/test/dayFixtures'
import { ConfirmMealPage } from './ConfirmMealPage'
import { clearConfirmed, peekConfirmed } from './justConfirmed'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDayData: vi.fn(),
  confirmMeal: vi.fn(),
  fetchBatchPlan: vi.fn(),
  moveStock: vi.fn(),
  fetchStockScraps: vi.fn(),
  keepStockScraps: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealLogs')>()),
  confirmMeal: mocks.confirmMeal,
}))
vi.mock('@/lib/stockScraps', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/stockScraps')>()),
  fetchStockScraps: mocks.fetchStockScraps,
  keepStockScraps: mocks.keepStockScraps,
}))
vi.mock('@/lib/plan', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/plan')>()),
  fetchBatchPlan: mocks.fetchBatchPlan,
}))
vi.mock('@/lib/stock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/stock')>()),
  moveStock: mocks.moveStock,
}))

function setup(url: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Pantalla Hoy</p> },
      { path: '/comida/:date/:meal', element: <ConfirmMealPage /> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const fridgePollo = {
  id: 's1',
  foodId: FOODS.pollo.id,
  dishId: null,
  location: 'fridge' as const,
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity: 450,
}

const fridgeSalmonDish = {
  id: 's2',
  foodId: null,
  dishId: SALMON_CON_PATATA.id,
  location: 'fridge' as const,
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity: 2,
}

// Abre el selector «Añadir…» de la tarjeta `index` y elige la opción.
async function addOther(user: ReturnType<typeof userEvent.setup>, option: string, index = 0) {
  await user.click(screen.getAllByRole('button', { name: /Añadir plato, sobras o alimento/ })[index])
  await user.click(await screen.findByRole('button', { name: option }))
}

// La tarjeta de «otra cosa» de Laura y su campo (la tarjeta del plan puede tener el mismo alimento).
const lauraCard = () => within(document.querySelector<HTMLElement>('[data-other-card="u2"]')!)
const lauraPollo = () => lauraCard().getByRole('textbox', { name: 'Pechuga de pollo' })

type SentLine = { foodId?: string; dishId?: string; quantity: number; userId?: string | null }
const sentLines = (call = 0): SentLine[] => mocks.confirmMeal.mock.calls[call][1].lines
// Lo que se manda de un alimento sumando las líneas de cada persona y de la olla.
const sentGrams = (foodId: string) =>
  sentLines()
    .filter((line) => line.foodId === foodId)
    .reduce((sum, line) => sum + line.quantity, 0)
const sentOf = (foodId: string, userId: string) =>
  sentLines().find((line) => line.foodId === foodId && line.userId === userId)?.quantity
const polloField = () => screen.getByRole('textbox', { name: 'Pechuga de pollo · Daniel' })
const findPolloField = () => screen.findByRole('textbox', { name: 'Pechuga de pollo · Daniel' })
// Un fijo de la receta: se sigue editando en «Sale del stock».
const findCarrotField = () => screen.findByRole('textbox', { name: 'Zanahoria · Daniel' })
const stockCard = () => within(screen.getByRole('group', { name: 'Sale del stock' }))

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

describe('ConfirmMealPage', () => {
  // El día del test es DAY: «hoy» es el día siguiente (el plazo de confirmación depende del reloj).
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [fridgePollo] }), error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
    mocks.moveStock.mockResolvedValue({ data: null, error: null })
    mocks.fetchStockScraps.mockResolvedValue({ data: [], error: null })
    mocks.keepStockScraps.mockResolvedValue({ data: null, error: null })
  })

  it('confirmar en dos toques manda las líneas y los registros con las macros planificadas', async () => {
    const user = userEvent.setup()
    const router = setup(`/comida/${DAY}/lunch`)

    expect(await screen.findByRole('heading', { level: 1, name: 'Lentejas con pollo' })).toBeInTheDocument()
    expect(screen.getByText('Almuerzo · martes 3 nov')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    const [householdId, input] = mocks.confirmMeal.mock.calls[0]
    expect(householdId).toBe('h1')
    expect(input).toMatchObject({ date: DAY, meal: 'lunch', cooked: null })
    expect(input.logs.map((log: { status: string }) => log.status)).toEqual(['eaten', 'eaten'])
    expect(input.logs[0].macros.kcal).toBeGreaterThan(0)
    expect(input.lines.some((line: { foodId?: string }) => line.foodId === FOODS.pollo.id)).toBe(true)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    // «Hoy» sabrá que tiene que hacer el gesto en esta comida.
    expect(peekConfirmed(DAY)).toMatchObject({ meal: 'lunch' })
    clearConfirmed()
  })

  const withByEyePollo = () => {
    const base = dayData({ stock: [fridgePollo] })
    const foods = base.foods.map((food) => (food.id === FOODS.pollo.id ? { ...food, stockMode: 'by_pack' as const } : food))
    mocks.fetchDayData.mockResolvedValue({ data: { ...base, foods }, error: null })
  }

  // La zanahoria es un fijo de 80 g por ración (160 g los dos), con un envase abierto de `quantity` gramos.
  const withOpenedCarrot = (quantity: number) => {
    const carrot = { ...fridgePollo, id: 's3', foodId: FOODS.zanahoria.id, location: 'pantry' as const, openedOn: DAY, quantity }
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [carrot] }), error: null })
  }
  // La zanahoria de Laura es la última línea: ahí va el resto.
  const GONE = /^Ya no queda/
  const carrotField = () => screen.getByRole('textbox', { name: 'Zanahoria · Laura' })
  const sentCarrot = () => sentGrams(FOODS.zanahoria.id)
  const sentStatuses = () => mocks.confirmMeal.mock.calls[0][1].logs.map((log: { status: string }) => log.status)
  const confirm = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
  }

  it('«Ya no queda» suma el resto a la línea sin marcar la comida como ajustada', async () => {
    withOpenedCarrot(200)
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    expect(await screen.findByText(/Salen 160 g y quedarían 40 g en la despensa\./)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: GONE }))

    expect(screen.getByText('Ya no queda. Se quitan los 40 g; lo comido no cambia.')).toBeInTheDocument()
    expect(screen.queryByText(/quedarían/)).not.toBeInTheDocument()
    await expandStock(user)
    expect(carrotField()).toHaveValue('120')
    await confirm(user)
    expect(sentCarrot()).toBe(200)
    expect(sentStatuses()).toEqual(['eaten', 'eaten'])
  })

  it('«Deshacer» vuelve a la cantidad propuesta y a preguntar', async () => {
    withOpenedCarrot(200)
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await user.click(await screen.findByRole('button', { name: GONE }))

    await user.click(screen.getByRole('button', { name: 'Deshacer: Zanahoria' }))

    await expandStock(user)
    expect(carrotField()).toHaveValue('80')
    await confirm(user)
    expect(sentCarrot()).toBe(160)
    expect(sentStatuses()).toEqual(['eaten', 'eaten'])
  })

  it('editar a mano después de «Ya no queda» vuelve a contar como cambio', async () => {
    withOpenedCarrot(200)
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await user.click(await screen.findByRole('button', { name: GONE }))
    await expandStock(user)
    await user.clear(carrotField())
    await user.type(carrotField(), '100')
    expect(screen.queryByText(/Ya no queda\. Se quitan/)).not.toBeInTheDocument()

    await confirm(user)

    expect(sentOf(FOODS.zanahoria.id, 'u2')).toBe(100)
    // Solo cambió lo de Laura.
    expect(sentStatuses()).toEqual(['eaten', 'adjusted'])
  })

  it('con una cantidad escrita distinta de la propuesta no se pregunta por el resto', async () => {
    withOpenedCarrot(200)
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await screen.findByRole('button', { name: GONE })
    await expandStock(user)

    await user.clear(carrotField())
    await user.type(carrotField(), '100')

    expect(screen.queryByRole('button', { name: GONE })).not.toBeInTheDocument()
    expect(screen.queryByText(/quedarían/)).not.toBeInTheDocument()
  })

  it('si otra persona apunta lo mismo en «Otra cosa», el resto cuenta lo suyo', async () => {
    withOpenedCarrot(200)
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await choose(user, 'Laura', 'other')
    await addOther(user, FOODS.zanahoria.name)
    const laura = lauraCard().getByRole('textbox', { name: 'Zanahoria' })
    await user.clear(laura)
    await user.type(laura, '90')

    // 80 g del plan + 90 g de Laura: quedan 30 g en el envase.
    expect(screen.getByText(/quedarían 30 g/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: GONE }))
    await confirm(user)

    expect(sentCarrot()).toBe(200)
  })

  it('en una comida mixta, «Ya no queda» manda los dos decimales del envase', async () => {
    withOpenedCarrot(99.75)
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await choose(user, 'Laura', 'other')
    await addOther(user, 'Salmón con patata')

    await user.click(screen.getByRole('button', { name: GONE }))
    await confirm(user)

    expect(sentCarrot()).toBe(99.75)
  })

  it('«Sigue ahí» no cambia lo que sale y, al guardar, recuerda ese envase', async () => {
    withOpenedCarrot(200)
    mocks.fetchStockScraps.mockResolvedValue({
      data: [{ itemId: 's3', foodId: FOODS.zanahoria.id, location: 'pantry', quantity: 40, taken: 160, since: '2026-11-03T12:00:00Z' }],
      error: null,
    })
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    await user.click(await screen.findByRole('button', { name: 'Sigue ahí: Zanahoria' }))

    expect(screen.getByText('Siguen 40 g en la despensa.')).toBeInTheDocument()
    await confirm(user)
    expect(sentCarrot()).toBe(160)
    await waitFor(() => expect(mocks.keepStockScraps).toHaveBeenCalledWith('h1', ['s3']))
  })

  it('en «Otra cosa» una cantidad de mil gramos se escribe sin punto de millar', async () => {
    const base = dayData({ stock: [fridgePollo] })
    // La ración del pollo es un paquete de 1 kg.
    const foods = base.foods.map((food) =>
      food.id === FOODS.pollo.id ? { ...food, units: [{ id: 'u-kilo', name: 'paquete', grams: 1000 }], portionUnitId: 'u-kilo' } : food,
    )
    mocks.fetchDayData.mockResolvedValue({ data: { ...base, foods }, error: null })
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await choose(user, 'Laura', 'other')
    await addOther(user, FOODS.pollo.name)

    expect(lauraPollo()).toHaveValue('1000')
  })

  it('una línea de mil gramos o más se manda entera', async () => {
    const base = dayData({ stock: [fridgePollo] })
    // 1200 g por ración.
    const dishes = base.dishes.map((dish) => ({
      ...dish,
      ingredients: dish.ingredients.map((item) => (item.foodId === FOODS.zanahoria.id ? { ...item, unitGrams: 1200 } : item)),
    }))
    mocks.fetchDayData.mockResolvedValue({ data: { ...base, dishes }, error: null })
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    expect(await screen.findByRole('textbox', { name: 'Zanahoria · Daniel' })).toHaveValue('1200')
    await confirm(user)

    expect(sentCarrot()).toBe(2400)
    expect(sentStatuses()).toEqual(['eaten', 'eaten'])
  })

  it('lo «a ojo» no sale en «Sale del stock» ni se manda', async () => {
    withByEyePollo()
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await findCarrotField()
    expect(stockCard().queryByText('Pechuga de pollo')).not.toBeInTheDocument()
    expect(polloField()).toHaveAccessibleDescription(/A ojo: no resta del stock/)

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const input = mocks.confirmMeal.mock.calls[0][1]
    expect(input.logs.map((log: { status: string }) => log.status)).toEqual(['eaten', 'eaten'])
    expect(input.lines.some((line: { foodId?: string }) => line.foodId === FOODS.pollo.id)).toBe(false)
  })

  it('el control de toda la casa cambia a todos de un toque y queda sin elegir si uno difiere', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    const all = within(await screen.findByRole('group', { name: '¿Cómo fue?' }))
    expect(all.getByRole('button', { name: 'Comido' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(all.getByRole('button', { name: 'Saltada' }))
    expect(await chosen('Laura')).toBe('skipped')
    expect(await chosen('Daniel')).toBe('skipped')

    await choose(user, 'Laura', 'eaten')
    for (const button of all.getAllByRole('button')) expect(button).toHaveAttribute('aria-pressed', 'false')
  })

  it('en «Otra cosa» lo «a ojo» cuenta en los macros, lo dice y no sale del stock', async () => {
    withByEyePollo()
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await chooseAll(user, 'other')
    await addOther(user, FOODS.pollo.name, 0)
    await addOther(user, FOODS.pollo.name, 1)
    expect(lauraCard().getByText('A ojo: no resta del stock')).toBeInTheDocument()
    expect(screen.queryByText(/Falta \d+ ingrediente/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const input = mocks.confirmMeal.mock.calls[0][1]
    expect(input.logs[1]).toMatchObject({ status: 'other' })
    expect(input.logs[1].macros.kcal).toBeGreaterThan(0)
    expect(input.lines).toEqual([])
  })

  it('tocar a la otra persona, o lo ya elegido, no borra la cantidad escrita de una línea de stock', async () => {
    withOpenedCarrot(200)
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await expandStock(user)
    const field = await screen.findByRole('textbox', { name: 'Zanahoria · Laura' })
    await user.clear(field)
    await user.type(field, '95')

    await choose(user, 'Laura', 'eaten')
    expect(carrotField()).toHaveValue('95')
    await choose(user, 'Daniel', 'skipped')
    await expandStock(user)
    expect(screen.getByRole('textbox', { name: /^Zanahoria/ })).toHaveValue('95')
  })

  it('cambiar una cantidad manda como ajustada solo a esa persona', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    const field = await findPolloField()
    await user.clear(field)
    await user.type(field, '100')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentStatuses()).toEqual(['adjusted', 'eaten'])
    expect(sentOf(FOODS.pollo.id, 'u1')).toBe(100)
  })

  it('sin «otra cosa» una cantidad con dos decimales sale tal cual, sin redondear', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    const field = await findPolloField()
    await user.clear(field)
    await user.type(field, '100,25')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentOf(FOODS.pollo.id, 'u1')).toBe(100.25)
  })

  it('una cantidad en 0 quita la línea de esa persona', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    const field = await findPolloField()
    await user.clear(field)
    await user.type(field, '0')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect(sentOf(FOODS.pollo.id, 'u1')).toBeUndefined()
    expect(sentOf(FOODS.pollo.id, 'u2')).toBeGreaterThan(0)
  })

  it('una cantidad no válida da error de campo y no envía', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    const field = await findPolloField()
    await user.clear(field)
    await user.type(field, 'abc')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Revisa la cantidad de Pechuga de pollo.')
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })

  it('con ?como=fuera, Guardar manda fuera de casa normal y sin líneas', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch?como=fuera`)

    await user.click(await screen.findByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const input = mocks.confirmMeal.mock.calls[0][1]
    expect(input.lines).toEqual([])
    expect(input.logs.map((log: { status: string; awaySize: string }) => [log.status, log.awaySize])).toEqual([
      ['away', 'normal'],
      ['away', 'normal'],
    ])
  })

  it('quien la tenía «Fuera» en el plan y la come en casa gasta y apunta lo mismo que sin la ausencia', async () => {
    const user = userEvent.setup()
    const shownKcal = () => screen.getAllByText(/^≈ [\d.]+ kcal$/).map((node) => node.textContent)
    setup(`/comida/${DAY}/lunch`)
    await screen.findByRole('button', { name: /^Confirmar/ })
    const kcalAtHome = shownKcal()
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    const atHome = mocks.confirmMeal.mock.calls[0][1]
    cleanup()

    const away = ['u1', 'u2'].map((userId) => ({ date: DAY, meal: 'lunch' as const, userId }))
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({ stock: [fridgePollo], plan: { personChoices: [], choices: [],away, batches: [] } }),
      error: null,
    })
    setup(`/comida/${DAY}/lunch`)
    await chooseAll(user, 'eaten')
    await waitFor(() => expect(shownKcal()).toEqual(kcalAtHome))
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(2))
    expect(mocks.confirmMeal.mock.calls[1][1]).toEqual(atHome)
  })

  describe('«Otra cosa»', () => {
    beforeEach(() => {
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [fridgePollo, fridgeSalmonDish] }), error: null })
    })

    it('para todos: manda estado «other», las kcal reales y lo apuntado como salida', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)

      await chooseAll(user, 'other')
      expect(screen.queryByText('Sale del stock')).not.toBeInTheDocument()
      await addOther(user, 'Pechuga de pollo', 0)
      await addOther(user, 'Salmón con patata · 2 raciones', 1)
      await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

      await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
      const input = mocks.confirmMeal.mock.calls[0][1]
      expect(input.logs.map((log: { status: string; awaySize: string | null }) => [log.status, log.awaySize])).toEqual([
        ['other', null],
        ['other', null],
      ])
      // 250 g de pechuga recomendados (110 kcal/100 g) para Daniel; una ración de salmón con patata para Laura.
      expect(input.logs[0].macros.kcal).toBeCloseTo(275, 0)
      expect(input.logs[1].macros.kcal).toBeGreaterThan(0)
      expect(input.lines).toEqual(
        expect.arrayContaining([
          { foodId: FOODS.pollo.id, quantity: 250, userId: 'u1' },
          { dishId: SALMON_CON_PATATA.id, quantity: 1, userId: 'u2' },
        ]),
      )
      expect(input.cooked).toBeNull()
      expect(input.logs.map((log: { fromPot: boolean }) => log.fromPot)).toEqual([false, false])
    })

    it('mixto: uno come el plan y el otro «otra cosa»; del plan sale solo la parte de quien lo come', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)

      await choose(user, 'Laura', 'other')
      await addOther(user, 'Salmón con patata · 2 raciones')
      await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

      await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
      const input = mocks.confirmMeal.mock.calls[0][1]
      expect(input.logs.map((log: { status: string }) => log.status)).toEqual(['eaten', 'other'])
      expect(input.lines).toEqual(expect.arrayContaining([{ dishId: SALMON_CON_PATATA.id, quantity: 1, userId: 'u2' }]))
      const pollo = input.lines.find((line: { foodId?: string }) => line.foodId === FOODS.pollo.id)
      expect(pollo.quantity).toBeGreaterThan(0)
      // Solo Daniel come lo del plan: 1 ración de zanahoria (80 g), no las dos.
      expect(input.lines.find((line: { foodId?: string }) => line.foodId === FOODS.zanahoria.id).quantity).toBe(80)
    })

    it('sin nada apuntado no envía y dice de quién falta', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)

      await choose(user, 'Laura', 'other')
      await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Apunta qué comió Laura.')
      expect(mocks.confirmMeal).not.toHaveBeenCalled()
    })

    it('un plato de la biblioteca trae sus ingredientes editables y las kcal siguen lo que se escribe', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)

      await choose(user, 'Laura', 'other')
      await addOther(user, 'Salmón con patata')
      expect(lauraCard().getByText('Cocinado ahora: revisa los gramos de la ración.')).toBeInTheDocument()
      const kcalBefore = screen.getAllByText(/^≈ \d+ kcal$/).at(-1)!.textContent
      const field = screen.getByRole('textbox', { name: 'Salmón' })
      await user.clear(field)
      await user.type(field, '300')

      await waitFor(() => expect(screen.getAllByText(/^≈ \d+ kcal$/).at(-1)!.textContent).not.toBe(kcalBefore))
      await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
      await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
      const lines = mocks.confirmMeal.mock.calls[0][1].lines
      expect(lines.find((line: { foodId?: string }) => line.foodId === FOODS.salmon.id).quantity).toBe(300)
    })

    it('quitar una cosa la saca de la lista y una cantidad no válida no envía', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)

      await choose(user, 'Laura', 'other')
      await addOther(user, 'Pechuga de pollo')
      await user.click(screen.getByRole('button', { name: 'Quitar Pechuga de pollo' }))
      expect(screen.queryByRole('button', { name: 'Quitar Pechuga de pollo' })).not.toBeInTheDocument()

      await addOther(user, 'Pechuga de pollo')
      const field = lauraPollo()
      await user.clear(field)
      await user.type(field, 'abc')
      await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Revisa la cantidad de Pechuga de pollo.')
      expect(field).toHaveFocus()
      expect(mocks.confirmMeal).not.toHaveBeenCalled()
    })

    it('cada tarjeta lleva el nombre en el título, su propio selector y las kcal solo ahí', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)

      await chooseAll(user, 'other')

      expect(screen.getByRole('heading', { name: 'Qué comió Daniel' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Qué comió Laura' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Añadir plato, sobras o alimento de Laura/ })).toBeInTheDocument()
      expect(screen.queryByText(/^≈ \d+ kcal$/)).not.toBeInTheDocument()
      await addOther(user, 'Pechuga de pollo', 0)
      expect(screen.getAllByText('≈ 275 kcal')).toHaveLength(1)
      // Mejora 84: entra con la cantidad recomendada, editable, y la marca lo dice.
      expect(screen.getByText('recomendado: 250 g')).toBeInTheDocument()
    })

    it('el aviso de «falta apuntar» sale en la tarjeta de esa persona, lleva el foco a su selector y se va al añadir', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)

      await chooseAll(user, 'other')
      await addOther(user, 'Pechuga de pollo', 1)
      await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Apunta qué comió Daniel.')
      expect(alert.closest('[data-other-card]')).toHaveAttribute('data-other-card', 'u1')
      expect(screen.getByRole('button', { name: /Añadir plato, sobras o alimento de Daniel/ })).toHaveFocus()
      await addOther(user, 'Pechuga de pollo', 0)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('avisa en la tarjeta de lo que falta en casa', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)

      await choose(user, 'Laura', 'other')
      await addOther(user, 'Pechuga de pollo')
      expect(lauraCard().queryByRole('status')).not.toBeInTheDocument()
      const field = lauraPollo()
      await user.clear(field)
      await user.type(field, '900')

      expect(lauraCard().getByRole('status')).toHaveTextContent('Falta 1 ingrediente en casa')
    })

    it('quitar se puede deshacer y recupera la cantidad escrita', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)

      await choose(user, 'Laura', 'other')
      await addOther(user, 'Pechuga de pollo')
      const field = lauraPollo()
      await user.clear(field)
      await user.type(field, '175')
      await user.click(screen.getByRole('button', { name: 'Quitar Pechuga de pollo' }))

      const undo = screen.getByRole('button', { name: 'Deshacer' })
      expect(undo).toHaveFocus()
      expect(screen.getByText('Has quitado Pechuga de pollo.')).toBeInTheDocument()
      await user.click(undo)

      expect(lauraPollo()).toHaveValue('175')
      expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Añadir plato, sobras o alimento de Laura/ })).toHaveFocus()
    })
  })

  it('una cantidad no válida del plan lleva el foco al campo', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    const field = await findPolloField()
    await user.clear(field)
    await user.type(field, 'abc')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    expect(field).toHaveFocus()
  })

  it('el aviso del plan sale en «Sale del stock» y se va al corregir', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    const field = await findCarrotField()
    await user.clear(field)
    await user.type(field, '-3')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    const alert = await screen.findByRole('alert')
    expect(screen.getByRole('group', { name: 'Sale del stock' })).toContainElement(alert)
    expect(field).toHaveFocus()
    await user.clear(field)
    await user.type(field, '3')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('con cantidades mal en las dos tarjetas, el aviso y el foco van a la primera', async () => {
    const user = userEvent.setup()
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [fridgePollo] }), error: null })
    setup(`/comida/${DAY}/lunch`)

    await choose(user, 'Laura', 'other')
    await addOther(user, 'Pechuga de pollo')
    await user.clear(lauraPollo())
    await user.type(lauraPollo(), 'abc')
    const planField = stockCard().getByRole('textbox', { name: /Zanahoria/ })
    await user.clear(planField)
    await user.type(planField, 'xyz')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    const alert = await screen.findByRole('alert')
    expect(screen.getByRole('group', { name: 'Qué comió Laura' })).toContainElement(alert)
    expect(lauraPollo()).toHaveFocus()

    await user.clear(lauraPollo())
    await user.type(lauraPollo(), '100')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    expect(screen.getByRole('group', { name: 'Sale del stock' })).toContainElement(await screen.findByRole('alert'))
    expect(planField).toHaveFocus()
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })

  it('«Sale del stock» agrupa lo de cada persona, y cada línea mira lo que dejan las de antes', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await expandStock(user)

    const card = within(await screen.findByRole('group', { name: 'Sale del stock' }))
    expect(card.getAllByRole('heading', { level: 3 }).map((node) => node.textContent)).toEqual(['Daniel', 'Laura'])
    expect(within(card.getByRole('list', { name: 'Laura' })).getByRole('textbox', { name: 'Zanahoria · Laura' })).toBeInTheDocument()
    expect(within(card.getByRole('list', { name: 'Daniel Lo principal' })).getByText(/nevera/)).toBeInTheDocument()
    expect(card.queryByText(/para los dos/i)).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Zanahoria · Daniel' })).toHaveAccessibleDescription(/^No hay en casa · 1 ud\s*$/)
  })

  it('con una persona fuera no dice «para los dos»', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    await choose(user, 'Laura', 'skipped')

    expect(stockCard().queryByText(/para los dos|para \d/i)).not.toBeInTheDocument()
  })

  it('cada cantidad se describe con su procedencia, su unidad y su error', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    const field = await findCarrotField()
    expect(field).toHaveAccessibleDescription(/^No hay en casa · 1 ud\s*$/)
    await user.clear(field)
    await user.type(field, 'abc')
    expect(field).toHaveAccessibleDescription(/De 0 a 5.000 g./)
  })

  it('«Nos la saltamos» manda saltada con macros 0', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    await chooseAll(user, 'skipped')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const input = mocks.confirmMeal.mock.calls[0][1]
    expect(input.logs[0]).toMatchObject({ status: 'skipped', macros: { kcal: 0, protein: 0, carbs: 0, fat: 0 } })
  })

  it('cada persona puede tener un estado distinto y la estimación cambia las kcal', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    await choose(user, 'Laura', 'away')
    await chooseSize(user, 'Laura', 'heavy')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const logs = mocks.confirmMeal.mock.calls[0][1].logs
    expect(logs[0].status).toBe('eaten')
    expect(logs[1]).toMatchObject({ status: 'away', awaySize: 'heavy' })
  })

  it('si nadie come, ofrece congelar lo fresco y lo mueve al guardar', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch?como=fuera`)

    await openStock(user)
    await user.click(await screen.findByRole('checkbox', { name: /Pechuga de pollo/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(mocks.moveStock).toHaveBeenCalledWith('h1', 's1', 'freezer'))
  })

  it('con toda la casa «Fuera» en el plan también ofrece congelar lo fresco', async () => {
    const away = ['u1', 'u2'].map((userId) => ({ date: DAY, meal: 'lunch' as const, userId }))
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({ stock: [fridgePollo], plan: { personChoices: [], choices: [],away, batches: [] } }),
      error: null,
    })
    setup(`/comida/${DAY}/lunch`)

    await openStock(userEvent.setup())
    expect(await screen.findByRole('checkbox', { name: /Pechuga de pollo/ })).toBeInTheDocument()
  })

  const BATCH = {
    id: 'b1',
    dishId: LENTEJAS_CON_POLLO.id,
    cookOn: DAY,
    meals: [
      { date: DAY, meal: 'lunch' as const },
      { date: '2026-11-04', meal: 'lunch' as const },
    ],
  }
  const withBatch = (extra: Partial<Parameters<typeof dayData>[0]> = {}) => {
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({ plan: { personChoices: [], choices: [], away: [], batches: [BATCH] }, ...extra }),
      error: null,
    })
    mocks.fetchBatchPlan.mockResolvedValue({ data: { meals: BATCH.meals, away: [] }, error: null })
  }
  const eatenLog = (userId: string, fromPot = true) => ({
    userId,
    status: 'eaten' as const,
    awaySize: null,
    macros: null,
    ...(fromPot ? { fromPot: true } : {}),
  })
  const confirmedBy = (...logs: ReturnType<typeof eatenLog>[]) => [{ date: DAY, meal: 'lunch' as const, missing: [], logs }]

  it('en una tanda manda la tanda entera, el sitio elegido y la ración de cada persona', async () => {
    const user = userEvent.setup()
    withBatch()
    setup(`/comida/${DAY}/lunch`)

    expect(await screen.findByText('Salen 4 raciones: 2 para hoy y 2 para guardar.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Congelador' }))
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const input = mocks.confirmMeal.mock.calls[0][1]
    expect(input.cooked).toEqual({ dishId: LENTEJAS_CON_POLLO.id, servings: 4, location: 'freezer' })
    expect(sentLines().filter((line) => line.dishId)).toEqual([
      { dishId: LENTEJAS_CON_POLLO.id, quantity: 1, userId: 'u1' },
      { dishId: LENTEJAS_CON_POLLO.id, quantity: 1, userId: 'u2' },
    ])
    expect(sentLines().filter((line) => line.foodId).every((line) => !line.userId)).toBe(true)
    expect(input.logs.map((log: { fromPot: boolean }) => log.fromPot)).toEqual([true, true])
  })

  it('con una persona ya confirmada pregunta solo por la otra, sin olla ni tanda', async () => {
    const user = userEvent.setup()
    const prepared = { ...fridgeSalmonDish, id: 's9', dishId: LENTEJAS_CON_POLLO.id, quantity: 3 }
    withBatch({ stock: [prepared], confirmations: confirmedBy(eatenLog('u1')) })
    setup(`/comida/${DAY}/lunch`)

    expect(await screen.findByText(/ya confirmado \(comió esto\)/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Cómo comió Daniel' })).not.toBeInTheDocument()
    expect(screen.queryByText('Cocinas la tanda')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Comió' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const input = mocks.confirmMeal.mock.calls[0][1]
    expect(input.logs.map((log: { userId: string; fromPot: boolean }) => [log.userId, log.fromPot])).toEqual([['u2', true]])
    expect(input.lines).toEqual([{ dishId: LENTEJAS_CON_POLLO.id, quantity: 1, userId: 'u2' }])
    expect(input.cooked).toBeNull()
  })

  it('si quien confirmó antes no comió de la olla, quien falta cocina la tanda', async () => {
    const user = userEvent.setup()
    withBatch({ confirmations: confirmedBy(eatenLog('u1', false)) })
    setup(`/comida/${DAY}/lunch`)

    expect(await screen.findByText('Salen 4 raciones: 1 para hoy y 3 para guardar.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(mocks.confirmMeal.mock.calls[0][1].cooked).toMatchObject({ servings: 4 })
  })

  it('cambiar la olla no marca como ajustada a quien no come de ella', async () => {
    const user = userEvent.setup()
    const data = withOwnLunch()
    mocks.fetchDayData.mockResolvedValue({ data: { ...data, plan: { ...data.plan, batches: [BATCH] } }, error: null })
    mocks.fetchBatchPlan.mockResolvedValue({
      data: { meals: BATCH.meals, away: [{ date: DAY, meal: 'lunch', userId: 'u2' }] },
      error: null,
    })
    setup(`/comida/${DAY}/lunch`)

    const pot = await screen.findByRole('textbox', { name: 'Zanahoria' })
    await user.clear(pot)
    await user.type(pot, '10')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentStatuses()).toEqual(['adjusted', 'eaten'])
  })

  it('con alguien que ya comió, no ofrece congelar lo fresco', async () => {
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({ stock: [fridgePollo], confirmations: confirmedBy(eatenLog('u1', false)) }),
      error: null,
    })
    setup(`/comida/${DAY}/lunch?como=fuera`)

    expect(await screen.findByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('si otro móvil confirmó antes, avisa y vuelve a cargar con quien falta', async () => {
    const user = userEvent.setup()
    mocks.fetchDayData
      .mockResolvedValueOnce({ data: dayData({ stock: [fridgePollo] }), error: null })
      .mockResolvedValue({
        data: dayData({ stock: [fridgePollo], confirmations: confirmedBy(eatenLog('u1', false)) }),
        error: null,
      })
    mocks.confirmMeal.mockResolvedValue({ data: null, error: { message: ALREADY_CONFIRMED } })
    setup(`/comida/${DAY}/lunch`)

    await user.click(await screen.findByRole('button', { name: /^Confirmar/ }))

    expect(await screen.findByText(/ya confirmado/)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(ALREADY_CONFIRMED)
    expect(screen.queryByLabelText('Cómo comió Daniel')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Cómo comió Laura')).toBeInTheDocument()
  })

  it('con opciones distintas dice la de cada persona y propone lo de las dos', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: withOwnLunch(), error: null })
    setup(`/comida/${DAY}/lunch`)

    expect(await screen.findByText('Salmón para una')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    const sent = mocks.confirmMeal.mock.calls[0][1]
    expect(sent.lines.map((line: { foodId: string }) => line.foodId)).toEqual(
      expect.arrayContaining(['f-salmon', 'f-lentejas', 'f-pollo']),
    )
    expect(sent.logs[0].macros).not.toEqual(sent.logs[1].macros)
  })

  it('si solo come quien eligió otra cosa, se titula con su opción', async () => {
    const data = withOwnLunch()
    const away = [{ date: DAY, meal: 'lunch' as const, userId: 'u1' }]
    mocks.fetchDayData.mockResolvedValue({ data: { ...data, plan: { ...data.plan, away } }, error: null })
    setup(`/comida/${DAY}/lunch`)

    expect(await screen.findByRole('heading', { level: 1, name: 'Salmón para una' })).toBeInTheDocument()
  })

  it('si falla la carga de la tanda, avisa y deja reintentar', async () => {
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({
        plan: {
          choices: [],
          personChoices: [],
          away: [],
          batches: [{ id: 'b1', dishId: LENTEJAS_CON_POLLO.id, cookOn: DAY, meals: [{ date: DAY, meal: 'lunch' }] }],
        },
      }),
      error: null,
    })
    mocks.fetchBatchPlan.mockResolvedValue({ data: null, error: { message: 'x' } })
    setup(`/comida/${DAY}/lunch`)

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido cargar la comida')
    expect(screen.queryByRole('button', { name: /^Confirmar/ })).not.toBeInTheDocument()
  })

  it('con las dos personas confirmadas lo dice', async () => {
    const log = (userId: string) => ({ userId, status: 'eaten' as const, awaySize: null, macros: null })
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({ confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: [log('u1'), log('u2')] }] }),
      error: null,
    })
    setup(`/comida/${DAY}/lunch`)

    expect(await screen.findByText('Esta comida ya está confirmada.')).toBeInTheDocument()
  })

  it('una comida de mañana no se puede confirmar todavía', async () => {
    setup('/comida/2099-01-01/lunch')
    expect(await screen.findByText(/Esta comida no se puede confirmar todavía|Podrás confirmarla/)).toBeInTheDocument()
  })

  it('antes de la hora dice desde cuándo se podrá confirmar y enseña la comida', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T13:00:00`))
    try {
      setup(`/comida/${DAY}/lunch`)
      expect(await screen.findByText('Podrás confirmarla desde las 14:00.')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: 'Lentejas con pollo' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Confirmar/ })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('pasado el plazo de 7 días no se puede confirmar y lo dice', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-12T10:00:00'))
    try {
      setup(`/comida/${DAY}/lunch`)
      expect(await screen.findByText('Ya ha pasado el plazo para confirmarla (7 días).')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Confirmar/ })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('si la RPC falla, muestra la alerta y no navega', async () => {
    const user = userEvent.setup()
    mocks.confirmMeal.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    const router = setup(`/comida/${DAY}/lunch`)

    await user.click(await screen.findByRole('button', { name: /^Confirmar/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(router.state.location.pathname).toBe(`/comida/${DAY}/lunch`)
  })

  it('si falla mover al congelador, avisa y no navega', async () => {
    const user = userEvent.setup()
    mocks.moveStock.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    const router = setup(`/comida/${DAY}/lunch?como=fuera`)

    await openStock(user)
    await user.click(await screen.findByRole('checkbox', { name: /Pechuga de pollo/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('La comida ya está confirmada, pero no se ha podido congelar todo.')
    expect(router.state.location.pathname).toBe(`/comida/${DAY}/lunch`)
  })

  it('si falla mover al congelador, al reintentar no vuelve a confirmar y repite solo el traslado', async () => {
    const user = userEvent.setup()
    mocks.moveStock
      .mockResolvedValueOnce({ data: null, error: { message: 'x' } })
      .mockResolvedValueOnce({ data: null, error: null })
    const router = setup(`/comida/${DAY}/lunch?como=fuera`)

    await openStock(user)
    await user.click(await screen.findByRole('checkbox', { name: /Pechuga de pollo/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('La comida ya está confirmada, pero no se ha podido congelar todo.')

    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(mocks.confirmMeal).toHaveBeenCalledTimes(1)
    expect(mocks.moveStock).toHaveBeenCalledTimes(2)
  })

  it('cada persona tiene su propia elección, también con estados mezclados', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    expect(await chosen('Daniel')).toBe('eaten')
    expect(await chosen('Laura')).toBe('eaten')
    await choose(user, 'Laura', 'skipped')

    expect(await chosen('Daniel')).toBe('eaten')
    expect(await chosen('Laura')).toBe('skipped')
  })

  it('lo que falta se avisa una sola vez, con la etiqueta «Faltan N» de «Sale del stock»', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [] }), error: null })
    setup(`/comida/${DAY}/lunch`)

    expect(await screen.findByText(/^Faltan \d+$/)).toBeInTheDocument()
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getAllByText(/No hay en casa/).length).toBeGreaterThan(1)
  })

  it('al congelar, cada envase dice si está abierto o cerrado', async () => {
    setup(`/comida/${DAY}/lunch?como=fuera`)
    await openStock(userEvent.setup())
    expect(await screen.findByRole('checkbox', { name: /Pechuga de pollo · .* · cerrado/ })).toBeInTheDocument()
  })

  it('si se la saltan no enseña kcal y los selectores siguen accesibles', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    expect(await screen.findAllByText(/kcal/)).not.toHaveLength(0)
    await chooseAll(user, 'skipped')
    // Lo que sale se desvanece un instante aparte, ya inerte.
    expect(screen.queryAllByText(/kcal/).filter((node) => !node.closest('[inert]'))).toHaveLength(0)
    expect(await chosen('Daniel')).toBe('skipped')
  })

  describe('lo que comí de verdad', () => {
    const view = buildDayView(dayData(), DAY)
    const pollo = view.people[0].portions!.meals.lunch!.mains.find((main) => main.foodId === FOODS.pollo.id)!
    const sentLog = (userId: string) =>
      mocks.confirmMeal.mock.calls[0][1].logs.find((log: { userId: string }) => log.userId === userId)
    const confirm = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
      await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    }
    const retype = async (user: ReturnType<typeof userEvent.setup>, field: HTMLElement, text: string) => {
      await user.clear(field)
      await user.type(field, text)
    }
    const panelOf = (name: string) => screen.getByRole('group', { name })
    const kcalOf = (name: string) => within(panelOf(name)).getByText(/kcal$/).textContent

    it('cada principal sale en el panel de su persona con lo propuesto', async () => {
      setup(`/comida/${DAY}/lunch`)

      expect(await findPolloField()).toHaveValue(String(pollo.grams))
      expect(within(panelOf('Daniel')).getByText('Lo que comió')).toBeInTheDocument()
      expect(panelOf('Daniel')).toContainElement(polloField())
      expect(screen.queryByRole('textbox', { name: 'AOVE · Daniel' })).not.toBeInTheDocument()
    })

    it('comer 20 g más sube las kcal solo de esa persona y manda esos macros como ajustada', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      const field = await findPolloField()
      const before = [kcalOf('Daniel'), kcalOf('Laura')]

      await retype(user, field, String(pollo.grams + 20))

      expect(kcalOf('Daniel')).not.toBe(before[0])
      expect(kcalOf('Laura')).toBe(before[1])
      await confirm(user)
      const planned = view.people[0].portions!.meals.lunch!.macros.kcal
      expect(sentLog('u1')).toMatchObject({ status: 'adjusted' })
      expect(sentLog('u1').macros.kcal).toBeCloseTo(planned + FOODS.pollo.kcal * 0.2)
      expect(sentLog('u2')).toMatchObject({ status: 'eaten' })
      expect(sentOf(FOODS.pollo.id, 'u1')).toBe(pollo.grams + 20)
    })

    it('«Sale del stock» enseña la cantidad corregida sin dejar editarla allí', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)

      await retype(user, await findPolloField(), '999')
      await expandStock(user)

      expect(stockCard().getByText('999')).toBeInTheDocument()
      expect(stockCard().queryByRole('textbox', { name: /Pechuga de pollo/ })).not.toBeInTheDocument()
      expect(stockCard().getByRole('list', { name: 'Daniel Lo principal' })).toBeInTheDocument()
      expect(stockCard().getAllByText('Lo demás se cambia aquí').length).toBeGreaterThan(0)
    })

    it('«Cambiar arriba» lleva al campo de esa persona', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      const field = await findPolloField()
      await expandStock(user)

      await user.click(stockCard().getByRole('button', { name: 'Cambiar arriba lo principal de Daniel' }))

      expect(field).toHaveFocus()
    })

    it('sin campo al que subir (la tanda) no ofrece «Cambiar arriba»', async () => {
      const user = userEvent.setup()
      withBatch()
      setup(`/comida/${DAY}/lunch`)
      await findPolloField()
      await expandStock(user)

      expect(stockCard().queryByRole('button', { name: /^Cambiar arriba/ })).not.toBeInTheDocument()
    })

    // Antes contaba en «Faltan N» pero su fila quedaba oculta al plegar.
    it('plegado, lo principal que falta se ve en «Lo principal»', async () => {
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [] }), error: null })
      setup(`/comida/${DAY}/lunch`)
      await findPolloField()
      // «Revisar stock» se abre solo aunque lo que falte sea solo principal.
      expect(screen.getByRole('button', { name: /Revisar stock/ })).toHaveAttribute('aria-expanded', 'true')

      const main = stockCard().getByRole('list', { name: 'Daniel Lo principal' })
      expect(within(main).getByText('Pechuga de pollo')).toBeInTheDocument()
    })

    it('volver a escribir lo propuesto la deja como que comió lo del plan', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      const field = await findPolloField()

      await retype(user, field, '1')
      await retype(user, field, String(pollo.grams))
      await confirm(user)

      expect(sentLog('u1')).toMatchObject({ status: 'eaten', macros: view.people[0].portions!.meals.lunch!.macros })
    })

    it('al enfocar el campo se selecciona la cifra para escribir encima', async () => {
      setup(`/comida/${DAY}/lunch`)
      const field = (await findPolloField()) as HTMLInputElement

      fireEvent.focus(field)

      expect(field.selectionStart).toBe(0)
      expect(field.selectionEnd).toBe(field.value.length)
    })

    it('una cantidad corregida ofrece volver a la propuesta, y al volver el botón desaparece', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      const field = await findPolloField()
      expect(screen.queryByRole('button', { name: /Volver a lo propuesto de Pechuga de pollo/ })).not.toBeInTheDocument()

      await retype(user, field, '1')
      await user.click(screen.getByRole('button', { name: /Volver a lo propuesto de Pechuga de pollo/ }))

      expect(field).toHaveValue(String(pollo.grams))
      expect(screen.queryByRole('button', { name: /Volver a lo propuesto/ })).not.toBeInTheDocument()
      await confirm(user)
      expect(sentLog('u1')).toMatchObject({ status: 'eaten' })
    })

    it('en unidad de ración, una unidad más son sus gramos más', async () => {
      const unit = { id: 'u-h', name: 'hamburguesa', grams: 5 }
      const foods = Object.values({ ...FOODS, pollo: { ...FOODS.pollo, units: [unit], portionUnitId: unit.id } })
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ foods, stock: [fridgePollo] }), error: null })
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      const field = await findPolloField()
      const count = Number((field as HTMLInputElement).value)
      expect(field).toHaveAccessibleDescription(`= ${count * 5} g`)

      await retype(user, field, String(count + 1))
      await confirm(user)

      expect(sentOf(FOODS.pollo.id, 'u1')).toBe((count + 1) * 5)
    })

    it('si todas sus principales salen de lo mismo, el aviso sale una sola vez por persona', async () => {
      withBatch()
      setup(`/comida/${DAY}/lunch`)
      await findPolloField()

      expect(within(panelOf('Daniel')).getAllByText(/Solo cuenta para sus kcal/)).toHaveLength(1)
      expect(screen.getByRole('textbox', { name: 'Lentejas · Daniel' })).toHaveAccessibleDescription(
        /la tanda ya está hecha/,
      )
    })

    it('con la tanda, corregir lo suyo solo cambia sus kcal: la olla y la tanda salen igual', async () => {
      const user = userEvent.setup()
      withBatch()
      setup(`/comida/${DAY}/lunch`)
      const field = await findPolloField()
      expect(field).toHaveAccessibleDescription(/Solo cuenta para sus kcal: la tanda ya está hecha\./)
      const cooked = stockCard().getByRole('textbox', { name: 'Pechuga de pollo' })
      const total = (cooked as HTMLInputElement).value

      await retype(user, field, '0')

      expect(cooked).toHaveValue(total)
      await confirm(user)
      expect(sentLog('u1')).toMatchObject({ status: 'adjusted', fromPot: true })
      expect(sentLog('u2')).toMatchObject({ status: 'eaten' })
      expect(sentGrams(FOODS.pollo.id)).toBe(Number(total))
    })

    it('una cantidad mal escrita avisa en el panel, lleva el foco y no envía', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      await openCards(user)
      const field = screen.getByRole('textbox', { name: 'Pechuga de pollo · Laura' })

      await retype(user, field, 'abc')
      await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

      expect(panelOf('Laura')).toContainElement(await screen.findByRole('alert'))
      expect(field).toHaveFocus()
      expect(field).toHaveAccessibleDescription(/De 0 a 5.000 g\./)
      // El aviso del campo no se repite a la vista: solo el general.
      expect(screen.getByText(/^De 0 a 5.000 g\./)).toHaveClass('sr-only')
      await expandStock(user)
      expect(stockCard().getByText('—')).toBeInTheDocument()
      expect(mocks.confirmMeal).not.toHaveBeenCalled()
    })

    it('una cantidad muy grande avisa sin impedir guardar (issue 301)', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      const field = await findPolloField()

      await retype(user, field, '1600')
      expect(screen.getByText(/Es mucha cantidad/)).toBeInTheDocument()
      await confirm(user)

      expect(mocks.confirmMeal).toHaveBeenCalled()
    })

    it('con una cantidad mal escrita no enseña las kcal de la anterior (issue 301)', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      await openCards(user)
      const field = screen.getByRole('textbox', { name: 'Pechuga de pollo · Laura' })
      const before = panelOf('Laura').textContent!.match(/≈ [\d.]+ kcal/g)!.length

      await retype(user, field, '9999')

      expect(panelOf('Laura').textContent!.match(/≈ [\d.]+ kcal/g)?.length ?? 0).toBe(before - 1)
      expect(panelOf('Laura')).not.toHaveTextContent('Sin objetivo')
    })

    it('con dos cantidades mal escritas, la segunda conserva su aviso a la vista', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      await retype(user, await findPolloField(), 'abc')
      await openCards(user)
      await retype(user, screen.getByRole('textbox', { name: 'Pechuga de pollo · Laura' }), 'xyz')
      await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

      const messages = await screen.findAllByText(/^De 0 a 5.000 g\./)
      expect(messages.filter((item) => item.classList.contains('sr-only'))).toHaveLength(1)
    })

    it('lo corregido se mantiene al cambiar cómo comió la otra persona', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      await retype(user, await findPolloField(), '200')

      await choose(user, 'Laura', 'skipped')

      expect(polloField()).toHaveValue('200')
      expect(screen.queryByRole('textbox', { name: 'Pechuga de pollo · Laura' })).not.toBeInTheDocument()
    })

    it('quien no come lo del plan no tiene campos ni manda lo corregido', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      await retype(user, await findPolloField(), 'abc')

      await choose(user, 'Daniel', 'skipped')
      await confirm(user)

      expect(sentLog('u1')).toMatchObject({ status: 'skipped' })
      expect(sentOf(FOODS.pollo.id, 'u1')).toBeUndefined()
    })

    it('una principal propuesta a 0 g no sale en «Sale del stock» hasta que se apunta algo', async () => {
      // Con mínimo 0 y los hidratos ya cubiertos por lo fijo, las lentejas salen a 0 g.
      const lentils = { ...LENTEJAS_CON_POLLO.ingredients[1], minAmount: 0, maxAmount: 0 }
      const dish = { ...LENTEJAS_CON_POLLO, ingredients: LENTEJAS_CON_POLLO.ingredients.map((item) => (item.id === lentils.id ? lentils : item)) }
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ dishes: [dish], stock: [fridgePollo] }), error: null })
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      const field = await screen.findByRole('textbox', { name: 'Lentejas · Daniel' })
      expect(field).toHaveValue('0')
      expect(stockCard().queryByText('Lentejas')).not.toBeInTheDocument()

      await retype(user, field, '50')
      await expandStock(user)

      expect(stockCard().getByText('Lentejas')).toBeInTheDocument()
      await confirm(user)
      expect(sentOf(FOODS.lentejas.id, 'u1')).toBe(50)
      expect(sentOf(FOODS.lentejas.id, 'u2')).toBeUndefined()
    })

    it('«Ya no queda» sobre una principal gasta el envase sin tocar sus kcal, y corregirla lo descarta', async () => {
      const grams = view.people[0].portions!.meals.lunch!.mains.find((main) => main.foodId === FOODS.pollo.id)!.grams
      const second = view.people[1].portions!.meals.lunch!.mains.find((main) => main.foodId === FOODS.pollo.id)!.grams
      const pack = { ...fridgePollo, openedOn: '2026-11-01', quantity: grams + second + 10 }
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [pack] }), error: null })
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)
      await openCards(user)
      const field = screen.getByRole('textbox', { name: 'Pechuga de pollo · Laura' })

      await user.click(await screen.findByRole('button', { name: /^Ya no queda/ }))
      expect(field).toHaveValue(String(second))
      expect(stockCard().getByRole('button', { name: /^Deshacer/ })).toBeInTheDocument()
      await retype(user, field, String(second + 1))
      expect(screen.queryByRole('button', { name: /^Deshacer/ })).not.toBeInTheDocument()
      await retype(user, field, String(second))
      await user.click(screen.getByRole('button', { name: /^Ya no queda/ }))
      await confirm(user)

      expect(sentLog('u2')).toMatchObject({ status: 'eaten' })
      expect(sentOf(FOODS.pollo.id, 'u2')).toBe(second + 10)
    })
  })

  describe('raciones de un plato preparado', () => {
    const preparedLentejas = {
      id: 's9',
      foodId: null,
      dishId: LENTEJAS_CON_POLLO.id,
      location: 'fridge' as const,
      openedOn: null,
      listWeek: null,
      createdAt: '2026-11-01T10:00:00Z',
      quantity: 3,
    }

    beforeEach(() => {
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [preparedLentejas] }), error: null })
    })

    it('se escriben en «raciones» y más de 100 o con decimales da error en el campo', async () => {
      const user = userEvent.setup()
      setup(`/comida/${DAY}/lunch`)

      await expandStock(user)
      const field = await screen.findByRole('textbox', { name: 'Lentejas con pollo · Daniel' })
      await user.clear(field)
      await user.type(field, '101')
      expect(screen.getByText('Raciones enteras, de 0 a 100.')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
      expect(mocks.confirmMeal).not.toHaveBeenCalled()

      await user.clear(field)
      await user.type(field, '1,5')
      expect(screen.getByText('Raciones enteras, de 0 a 100.')).toBeInTheDocument()

      await user.clear(field)
      await user.type(field, '2')
      expect(screen.queryByText('Raciones enteras, de 0 a 100.')).not.toBeInTheDocument()
      expect(screen.getByText('raciones')).toBeInTheDocument()
      expect(screen.getByText('ración')).toBeInTheDocument()
    })

    it('cambiar la proteína deja la ración en casa y salen el sustituto y lo demás del plato (#300)', async () => {
      const user = userEvent.setup()
      const salmon = { ...preparedLentejas, id: 's10', foodId: FOODS.salmon.id, dishId: null, quantity: 500 }
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [preparedLentejas, salmon] }), error: null })
      setup(`/comida/${DAY}/lunch`)

      await user.click(await screen.findByRole('button', { name: 'Opciones de Pechuga de pollo · Daniel' }))
      await user.click(screen.getByRole('menuitem', { name: /^Cambiar por…/ }))
      await user.click(await screen.findByRole('button', { name: FOODS.salmon.name }))

      expect(screen.getByText(/la ración preparada se queda en casa/)).toBeInTheDocument()
      await confirm(user)

      const mine = sentLines().filter((line) => line.userId === 'u1')
      expect(mine.filter((line) => line.dishId)).toEqual([])
      expect(mine.map((line) => line.foodId)).toEqual(expect.arrayContaining([FOODS.salmon.id, FOODS.lentejas.id]))
      expect(mine.map((line) => line.foodId)).not.toContain(FOODS.pollo.id)
      // La otra persona sigue con su ración.
      expect(sentLines()).toContainEqual({ dishId: LENTEJAS_CON_POLLO.id, quantity: 1, userId: 'u2' })
    })
  })

  it('con parámetros malos vuelve a Hoy', async () => {
    setup('/comida/no-es-fecha/lunch')
    expect(await screen.findByText('Pantalla Hoy')).toBeInTheDocument()
  })

  it('si falla la carga del día, ofrece reintentar', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: null, error: { message: 'x' } })
    setup(`/comida/${DAY}/lunch`)
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
  })
})

// Issue 327: al recargar React no desmonta nada; aquí se simula guardando el almacenamiento antes de desmontar.
describe('recargar a mitad de confirmar', () => {
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [fridgePollo] }), error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
  })
  const stored = () => Object.entries({ ...sessionStorage }).filter(([key]) => key.startsWith('confirm-draft:'))
  const reload = () => {
    const kept = stored()
    cleanup()
    for (const [key, value] of kept) sessionStorage.setItem(key, value as string)
    setup(`/comida/${DAY}/lunch`)
  }

  it('conserva los gramos cambiados', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    const field = await findPolloField()
    expect(stored()).toHaveLength(0)
    await user.clear(field)
    await user.type(field, '222')

    reload()

    expect(await findPolloField()).toHaveValue('222')
  })

  it('al salir de la pantalla se olvida', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    const field = await findPolloField()
    await user.clear(field)
    await user.type(field, '222')
    expect(stored()).toHaveLength(1)

    cleanup()

    expect(stored()).toHaveLength(0)
  })

  it('al confirmar se olvida', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    const field = await findPolloField()
    await user.clear(field)
    await user.type(field, '222')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))

    expect(stored()).toHaveLength(0)
  })
})

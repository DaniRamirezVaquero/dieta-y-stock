import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { computeNeeds } from '@/lib/shoppingNeeds'
import { listRange, type ListScope } from '@/lib/shoppingRange'
import type { FoodPresence } from '@/lib/foodPresence'
import type { ShoppingExtra } from '@/lib/shoppingExtras'
import type { ShoppingSkip } from '@/lib/shoppingSkips'
import type { ShoppingStatic } from '@/lib/shoppingWeek'
import type { StockItem, WeekPurchase } from '@/lib/stock'
import type { DayData } from '@/lib/today'
import { dayData } from '@/test/dayData'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { FOODS, makeFood, LENTEJAS_CON_POLLO } from '@/test/dayFixtures'
import { openManualFood } from '@/test/openManualFood'
import { ShoppingPage } from './ShoppingPage'

// La espera real (2,5 s) alargaría cada test: aquí es lo bastante corta para esperarla y lo bastante larga para comprobar que se espera.
// Con la máquina cargada (cobertura) la espera puede alargarse: las búsquedas de «Comprado» tienen margen de sobra.
const SETTLED = { timeout: 4000 }
vi.mock('@/lib/shoppingSettle', () => ({ SETTLE_MS: 400, LEAVE_MS: 30, ENTER_MS: 30 }))

const mocks = vi.hoisted(() => ({
  createFood: vi.fn(),
  useAuth: vi.fn(),
  loadShoppingStatic: vi.fn(),
  loadShoppingStock: vi.fn(),
  addStock: vi.fn(),
  undoPurchase: vi.fn(),
  setFoodPresence: vi.fn(),
  fetchFoods: vi.fn(),
  deleteFood: vi.fn(),
  createHouseholdItem: vi.fn(),
  markHouseholdMissing: vi.fn(),
  setHouseholdQuantity: vi.fn(),
  searchMercadonaProducts: vi.fn(),
  replaceDietFood: vi.fn(),
  fetchShoppingMargin: vi.fn(),
  fetchMercadonaAisles: vi.fn(),
  setFoodStore: vi.fn(),
  removeShoppingExtras: vi.fn(),
  addShoppingSkip: vi.fn(),
  addShoppingExtra: vi.fn(),
  fetchFood: vi.fn(),
  saveFood: vi.fn(),
  removeShoppingSkip: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/shoppingWeek', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/shoppingWeek')>()),
  loadShoppingStatic: mocks.loadShoppingStatic,
  loadShoppingStock: mocks.loadShoppingStock,
}))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
  createFood: mocks.createFood,
  deleteFood: mocks.deleteFood,
  setFoodStore: mocks.setFoodStore,
  fetchFood: mocks.fetchFood,
  saveFood: mocks.saveFood,
}))
vi.mock('@/lib/foodSearch', () => ({ lookupFoodMacros: vi.fn().mockResolvedValue({ status: 'none' }), lookupByProductName: vi.fn() }))
vi.mock('@/lib/household', () => ({ fetchShoppingMargin: mocks.fetchShoppingMargin }))
vi.mock('@/lib/replaceFood', () => ({ replaceDietFood: mocks.replaceDietFood }))
vi.mock('@/lib/householdItems', () => ({
  createHouseholdItem: mocks.createHouseholdItem,
  markHouseholdMissing: mocks.markHouseholdMissing,
  setHouseholdQuantity: mocks.setHouseholdQuantity,
}))
vi.mock('@/lib/mercadona', () => ({
  searchMercadonaProducts: mocks.searchMercadonaProducts,
  fetchMercadonaAisles: mocks.fetchMercadonaAisles,
}))
vi.mock('@/lib/stock', () => ({ addStock: mocks.addStock, undoPurchase: mocks.undoPurchase }))
vi.mock('@/lib/shoppingExtrasData', () => ({ removeShoppingExtras: mocks.removeShoppingExtras, addShoppingExtra: mocks.addShoppingExtra }))
vi.mock('@/lib/shoppingSkips', () => ({ addShoppingSkip: mocks.addShoppingSkip, removeShoppingSkip: mocks.removeShoppingSkip }))
vi.mock('@/lib/foodPresence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foodPresence')>()),
  setFoodPresence: mocks.setFoodPresence,
}))

const MONDAY = '2026-11-02'
const ok = <T,>(data: T) => ({ data, error: null })
const failed = (message: string) => ({ data: null, error: { message } })
const bought = (itemId: string, extra: Partial<WeekPurchase> = {}): WeekPurchase => ({
  itemId,
  foodId: FOODS.pollo.id,
  listWeek: MONDAY,
  location: 'fridge',
  createdAt: '2026-11-02T10:00:00Z',
  grams: 5000,
  openedOn: null,
  touched: false, moved: false,
  ...extra,
})
// Una promesa que se resuelve a mano, para ordenar las respuestas.
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function item(extra: Partial<StockItem> = {}): StockItem {
  return {
    id: 's1',
    foodId: FOODS.pollo.id,
    dishId: null,
    location: 'fridge',
    openedOn: null,
    listWeek: null,
    createdAt: '2026-11-01T10:00:00Z',
    quantity: 100,
    ...extra,
  }
}

let data: DayData
let stock: StockItem[]
let purchases: WeekPurchase[]
let presence: Map<string, FoodPresence>
let extras: ShoppingExtra[]
let skips: ShoppingSkip[]
// Día simulado de la carga (la hora del sistema se fija en beforeEach).
let today = '2026-11-02'

// El pollo en carnicería y la zanahoria en frutería, para ver dos tiendas.
function withStores(base: DayData): DayData {
  return {
    ...base,
    foods: base.foods.map((food) => {
      if (food.id === FOODS.pollo.id) return { ...food, store: 'butcher' as const }
      if (food.id === FOODS.zanahoria.id) return { ...food, store: 'greengrocer' as const }
      return food
    }),
  }
}

function staticOf(monday: string, today: string, scope: ListScope = 'diet'): ShoppingStatic {
  const range = listRange(data.diets, monday, today, scope)
  return { monday, scope, range, data, views: range.dates.map((date) => ({ date, view: buildDayView(data, date) })) }
}

function setup(url = `/compra?semana=${MONDAY}`) {
  const router = createMemoryRouter(
    [
      { path: '/compra', element: <ShoppingPage /> },
      { path: '/mas/dietas/importar', element: <p>Importar</p> },
      { path: '/mas/perfil/:userId', element: <p>Perfil</p> },
    ],
    { initialEntries: [url] },
  )
  const { unmount } = render(<RouterProvider router={router} />)
  return { user: userEvent.setup(), router, unmount }
}

// Abre el grupo «Comprado» (donde van las filas marcadas).
const openBought = () => {
  const toggle = screen.getByRole('button', { name: /^Comprado \(\d+\)$/ })
  if (toggle.getAttribute('aria-expanded') === 'false') act(() => toggle.click())
}
// Los avisos con algo escrito (la región del de quitar está siempre montada, vacía).
const notices = () => screen.queryAllByRole('status').filter((node) => node.textContent !== '')
const rowOf = (name: string) => screen.getByRole('checkbox', { name: new RegExp(name) })
// Las acciones de una fila están siempre en el DOM (tapadas hasta deslizar): se pulsan igual.
async function openAdjust(user: ReturnType<typeof userEvent.setup>, name: string): Promise<HTMLElement> {
  const adjust = screen.getByRole('button', { name: `Ajustar ${name}` })
  await user.click(adjust)
  return adjust
}
// La unidad del editor es el chip de «AmountWithUnit»: abre la hoja con las unidades.
const unitChip = () => screen.getByRole('button', { name: /^Unidad: .*Cambiar unidad$/ })
async function chooseUnit(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  await user.click(unitChip())
  await user.click(screen.getByRole('option', { name }))
}
async function openDetails(user: ReturnType<typeof userEvent.setup>, name: string): Promise<HTMLElement> {
  const button = screen.getByRole('button', { name: `Detalles de ${name}` })
  await user.click(button)
  return button
}
const liOf = (name: string) => rowOf(name).closest('li') as HTMLElement
// Abre «Detalles» y lee sus datos como «Etiqueta: valor» (null si la fila no tiene detalles).
function detailsOf(name: string): string[] | null {
  const button = within(liOf(name)).queryByRole('button', { name: `Detalles de ${name}` })
  if (!button) return null
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button)
  const labels = within(liOf(name)).getByRole('group', { name: `Detalles de ${name}` }).querySelectorAll('dt')
  return [...labels].map((label) => `${label.textContent}: ${label.nextElementSibling?.textContent}`.replace(/\s+/g, ' '))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 2, 12))
  Object.values(mocks).forEach((mock) => mock.mockReset())
  data = withStores(dayData())
  stock = []
  purchases = []
  presence = new Map()
  extras = []
  skips = []
  today = '2026-11-02'
  mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
  mocks.loadShoppingStatic.mockImplementation(async (_hid: string, monday: string, _today: string, scope: ListScope) => ok(staticOf(monday, today, scope)))
  mocks.loadShoppingStock.mockImplementation(async () => ok({ extras, skips, stock, purchases, presence }))
  mocks.fetchShoppingMargin.mockResolvedValue(ok(15))
  mocks.setFoodPresence.mockResolvedValue(ok(null))
  mocks.addStock.mockResolvedValue(ok('new'))
  mocks.undoPurchase.mockResolvedValue(ok(null))
  mocks.addShoppingSkip.mockResolvedValue(ok(null))
  mocks.removeShoppingSkip.mockResolvedValue(ok(null))
  mocks.fetchMercadonaAisles.mockResolvedValue(failed('sin red'))
  // El estado de la pantalla se guarda en sessionStorage: cada test empieza limpio y con todas las tiendas abiertas.
  sessionStorage.clear()
  sessionStorage.setItem('app:shopping:foldedStores', '[]')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ShoppingPage lista', () => {
  it('agrupa por tienda con lo que falta y el progreso global', async () => {
    setup()
    expect(await screen.findByRole('heading', { name: 'Carnicería' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Frutería' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Mercadona' })).toBeInTheDocument()
    expect(screen.getAllByText(/^faltan \d+$/).length).toBeGreaterThanOrEqual(3)
    expect(screen.getByText('2–8 nov')).toBeInTheDocument()
    expect(rowOf('Pechuga de pollo')).not.toBeChecked()
  })


  it('usa el margen de la casa en la cuenta de la fila', async () => {
    mocks.fetchShoppingMargin.mockResolvedValue(ok(8))
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await user.click(screen.getByRole('button', { name: 'Por qué esa cantidad de Pechuga de pollo' }))
    expect(screen.getByText('Un poco más, margen del 8 %')).toBeInTheDocument()
  })

  it('con margen 0 no hay nota de margen', async () => {
    mocks.fetchShoppingMargin.mockResolvedValue(ok(0))
    setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await waitFor(() => expect(mocks.fetchShoppingMargin).toHaveBeenCalled())
    expect(screen.queryByText(/de más en lo que depende de vuestro objetivo/)).not.toBeInTheDocument()
    expect(screen.queryByText(/margen \d+ %/)).not.toBeInTheDocument()
  })

  it('no habla de margen si el plan no tiene principales (nadie con medidas)', async () => {
    data = withStores(dayData({ measurements: [] }))
    setup()
    await waitFor(() => expect(mocks.fetchShoppingMargin).toHaveBeenCalled())
    expect(await screen.findByRole('checkbox', { name: /Zanahoria/ })).toBeInTheDocument()
    expect(screen.queryByText(/de margen/)).not.toBeInTheDocument()
  })

  it('con lo justo en casa no pide nada solo por el margen', async () => {
    const { views } = staticOf(MONDAY, '2026-11-02')
    const needs = computeNeeds({ days: views, batches: [], prepared: new Map(), today: '2026-11-02' })
    stock = [item({ quantity: needs.needs.get(FOODS.pollo.id)!.grams })]
    setup()
    await screen.findByRole('checkbox', { name: /Zanahoria/ })
    expect(screen.queryByRole('checkbox', { name: /Pechuga de pollo/ })).not.toBeInTheDocument()
  })

  const withProduct = (thumbnailUrl: string | null) => ({
    id: '2787', name: 'Filetes pechuga de pollo', packaging: 'Bandeja', thumbnailUrl, sizeFormat: 'kg' as const,
    unitSize: 0.52, totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: true, isPack: false, ean: null, categoryId: null,
  })
  const PHOTO = 'https://prod-mercadona.imgix.net/images/a.jpg?fit=crop&h=300&w=300'
  const linkPollo = (product: ReturnType<typeof withProduct> | null) => {
    data = { ...data, foods: data.foods.map((food) => (food.id === FOODS.pollo.id ? { ...food, mercadonaProduct: product } : food)) }
  }

  const quantityOf = (row: HTMLElement) => (row.querySelector('.text-quantity') as HTMLElement).parentElement as HTMLElement

  it('la fila es una sola línea; los datos salen al pulsar «Detalles»', async () => {
    linkPollo(withProduct(null))
    stock = [item({ id: 's1', quantity: 100 }), item({ id: 'b', quantity: 130, listWeek: MONDAY })]
    purchases = [bought('b', { grams: 130 })]
    const { user } = setup()
    expect(await screen.findByRole('heading', { name: 'Carnicería' })).toBeInTheDocument()

    const row = liOf('Pechuga de pollo')
    expect(within(row).queryByText(/Bandeja|en casa|Filetes pechuga de pollo/)).not.toBeInTheDocument()
    expect(rowOf('Pechuga de pollo')).not.toHaveAccessibleName(/Bandeja/)
    // Sin datos, «Detalles» no lista ninguno.
    expect(detailsOf('Zanahoria')).toEqual([])

    expect(detailsOf('Pechuga de pollo')).toEqual(['Envase: Bandeja ≈520 g'])
    // Escape los cierra y deja el foco en su botón.
    await user.keyboard('{Escape}')
    expect(within(row).queryByRole('group', { name: 'Detalles de Pechuga de pollo' })).not.toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Detalles de Pechuga de pollo' })).toHaveFocus()
  })

  it('con foto, va entre la casilla y un nombre que baja de línea; la cantidad no se parte', async () => {
    const longName = 'Relleno para kebab con carne de pollo asado Hacendado ultracongelado'
    data = { ...data, foods: data.foods.map((food) => (food.id === FOODS.pollo.id ? { ...food, name: longName, mercadonaProduct: withProduct(PHOTO) } : food)) }
    setup()
    expect(await screen.findByRole('heading', { name: 'Carnicería' })).toBeInTheDocument()

    const row = liOf(longName)
    expect(within(row).getByText(longName)).toHaveClass('line-clamp-3', 'break-words')
    expect(quantityOf(row)).toHaveClass('whitespace-nowrap')
    expect(row.querySelector('img')).toHaveAttribute('width', '36')
    expect(within(row).queryByTestId('product-thumb-fallback')).not.toBeInTheDocument()
  })

  describe('deslizar una fila', () => {
    const swipeOf = (name: string) => liOf(name).querySelector('[data-swipe]') as HTMLElement
    const frontOf = (name: string) => liOf(name).querySelector('[data-swipe-front]') as HTMLElement
    // Un dedo que baja en el nombre, se mueve y se levanta.
    function drag(name: string, dx: number, dy = 0) {
      const target = within(liOf(name)).getByText(name)
      const from = { pointerId: 1, button: 0, clientX: 300, clientY: 300 }
      const to = { ...from, clientX: 300 + dx, clientY: 300 + dy }
      fireEvent.pointerDown(target, from)
      fireEvent.pointerMove(target, to)
      fireEvent.pointerUp(target, to)
    }
    const ready = async () => {
      const result = setup()
      await screen.findByRole('heading', { name: 'Carnicería' })
      return result
    }

    it('a la izquierda descubre «Detalles», «Por qué» y «Ajustar»; a la derecha la cierra', async () => {
      await ready()
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'false')
      const names = within(liOf('Pechuga de pollo')).getAllByRole('button').map((button) => button.getAttribute('aria-label'))
      expect(names).toEqual(['Cambiar la cantidad de Pechuga de pollo', 'Detalles de Pechuga de pollo', 'Por qué esa cantidad de Pechuga de pollo', 'Ajustar Pechuga de pollo'])

      drag('Pechuga de pollo', -90)
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'true')
      expect(frontOf('Pechuga de pollo').style.transform).toBe('translateX(-228px)')

      drag('Pechuga de pollo', 90)
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'false')
      expect(frontOf('Pechuga de pollo').style.transform).toBe('')
    })

    it('un arrastre corto no abre, y el clic con el que acaba un arrastre no marca', async () => {
      await ready()
      drag('Pechuga de pollo', -30)
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'false')

      drag('Pechuga de pollo', -90)
      fireEvent.click(rowOf('Pechuga de pollo'))
      expect(mocks.addStock).not.toHaveBeenCalled()
      expect(rowOf('Pechuga de pollo')).not.toBeChecked()
    })

    it('con las acciones a la vista, tocar la fila solo las cierra: no marca', async () => {
      await ready()
      drag('Pechuga de pollo', -90)
      drag('Pechuga de pollo', 0)
      fireEvent.click(rowOf('Pechuga de pollo'))

      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'false')
      expect(mocks.addStock).not.toHaveBeenCalled()
    })

    it('un movimiento sobre todo vertical es desplazar la página: no la abre', async () => {
      await ready()
      drag('Pechuga de pollo', -60, 90)
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'false')
      expect(frontOf('Pechuga de pollo')).toHaveClass('touch-pan-y', 'motion-reduce:transition-none')
      // La fila no puede apilarse por encima de la barra de navegación.
      expect(swipeOf('Pechuga de pollo')).toHaveClass('isolate')
    })

    it('se queda con el gesto horizontal, para que el navegador no se coma el toque siguiente', async () => {
      await ready()
      const target = within(liOf('Pechuga de pollo')).getByText('Pechuga de pollo')
      // `false` = alguien ha llamado a preventDefault.
      const touchMove = (clientX: number, clientY: number) => fireEvent.touchMove(target, { cancelable: true, touches: [{ clientX, clientY }] })
      fireEvent.pointerDown(target, { pointerId: 1, button: 0, clientX: 300, clientY: 300 })

      // La escucha la pone un efecto, que puede correr después de que la fila ya se vea.
      await waitFor(() => expect(touchMove(280, 302)).toBe(false))
      // Hacia arriba o abajo es desplazar la página: ese sigue siendo del navegador.
      expect(touchMove(298, 260)).toBe(true)
    })

    it('solo hay una abierta: tocar fuera la cierra', async () => {
      const { user } = await ready()
      drag('Pechuga de pollo', -90)
      drag('Zanahoria', -90)
      expect(swipeOf('Zanahoria')).toHaveAttribute('data-open', 'true')
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'false')

      await user.click(screen.getByRole('heading', { name: 'Carnicería' }))
      expect(swipeOf('Zanahoria')).toHaveAttribute('data-open', 'false')
    })

    it('con el teclado, la fila se abre al llegar a sus botones y se cierra al salir', async () => {
      await ready()
      const meals = screen.getByRole('button', { name: 'Por qué esa cantidad de Pechuga de pollo' })
      act(() => meals.focus())
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'true')
      act(() => screen.getByRole('button', { name: 'Ajustar Pechuga de pollo' }).focus())
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'true')
      act(() => rowOf('Pechuga de pollo').focus())
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'false')
    })

    it('un toque con el pulso tembloroso sigue marcando la casilla', async () => {
      await ready()
      drag('Pechuga de pollo', -12)
      fireEvent.click(rowOf('Pechuga de pollo'))
      await waitFor(() => expect(mocks.addStock).toHaveBeenCalled())
    })

    it('Escape cierra la fila abierta y deja el foco en su casilla', async () => {
      const { user } = await ready()
      act(() => screen.getByRole('button', { name: 'Ajustar Pechuga de pollo' }).focus())
      await user.keyboard('{Escape}')
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'false')
      expect(rowOf('Pechuga de pollo')).toHaveFocus()
    })

    it('abrir otra con el teclado cierra la que se abrió deslizando', async () => {
      await ready()
      drag('Pechuga de pollo', -90)
      act(() => screen.getByRole('button', { name: 'Ajustar Zanahoria' }).focus())
      expect(swipeOf('Zanahoria')).toHaveAttribute('data-open', 'true')
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'false')
    })

    it('cerrar el editor con su botón no deja el foco en un botón tapado', async () => {
      const { user } = await ready()
      const adjust = await openAdjust(user, 'Pechuga de pollo')
      await user.click(adjust)
      expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()
      expect(rowOf('Pechuga de pollo')).toHaveFocus()
    })

    it('al pulsar una acción la fila se cierra y el foco pasa a lo que se abre debajo', async () => {
      const { user } = await ready()
      drag('Pechuga de pollo', -90)
      const adjust = await openAdjust(user, 'Pechuga de pollo')
      expect(swipeOf('Pechuga de pollo')).toHaveAttribute('data-open', 'false')
      expect(adjust).toHaveAttribute('aria-expanded', 'true')
      expect(document.getElementById(adjust.getAttribute('aria-controls') as string)).toHaveFocus()
      expect(screen.getByLabelText('Cantidad')).toBeInTheDocument()
    })

  })

  it('plegar el editor se lleva el aviso de cantidad no válida', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    const adjust = await openAdjust(user, 'Pechuga de pollo')
    await user.clear(screen.getByLabelText('Cantidad'))
    await user.click(screen.getByRole('button', { name: 'Comprado' }))
    expect(screen.getByRole('alert')).toHaveTextContent('mayor que 0')

    await user.click(adjust)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('al marcar la fila vinculada, el nombre se tacha', async () => {
    const filetes = {
      id: '2787', name: 'Filetes pechuga de pollo', packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg' as const,
      unitSize: 0.52, totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: true, isPack: false, ean: null, categoryId: null,
    }
    data = { ...data, foods: data.foods.map((food) => (food.id === FOODS.pollo.id ? { ...food, mercadonaProduct: filetes } : food)) }
    stock = [item({ id: 'b', quantity: 5000, listWeek: MONDAY })]
    purchases = [bought('b')]
    setup()
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    expect(screen.getByText('Pechuga de pollo', { selector: 'span' })).toHaveClass('line-through')
  })

  it('lo que ya está comprado sale marcado y lo que hay en casa, en el desplegable', async () => {
    stock = [item({ id: 'b', quantity: 5000, listWeek: MONDAY }), item({ id: 'c', foodId: FOODS.lentejas.id, quantity: 9000, location: 'pantry' })]
    purchases = [bought('b')]
    setup()
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    expect(rowOf('Pechuga de pollo')).toBeChecked()
    // La carnicería no tiene nada pendiente: no sale. Lo marcado vive en «Comprado».
    expect(screen.queryByRole('heading', { name: 'Carnicería' })).not.toBeInTheDocument()
    const covered = screen.getByText(/Ya lo tienes en casa \(\d+\)/)
    expect(covered).toBeInTheDocument()
    expect(within(covered.closest('section') as HTMLElement).getByText('Lentejas')).toBeInTheDocument()
  })

  it('«Ya lo tienes en casa» enseña los platos ya cocinados (#324)', async () => {
    stock = [item({ id: 'p', foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 2 })]
    const { user } = setup()

    await user.click(await screen.findByRole('button', { name: /^Ya lo tienes en casa/ }))

    const cooked = screen.getByRole('list', { name: 'Platos ya cocinados' })
    expect(within(cooked).getByRole('listitem')).toHaveTextContent(/Lentejas con pollo · almuerzo del .+ · 2 raciones/)
  })

  it('lo marcado sale de su tienda y va a «Comprado», cerrado, con el recuento de la tienda', async () => {
    stock = [item({ id: 'b', quantity: 5000, listWeek: MONDAY })]
    purchases = [bought('b')]
    setup()
    await screen.findByRole('heading', { name: 'Frutería' })
    const group = screen.getByText('Comprado (1)').closest('section') as HTMLElement
    expect(within(group).getByRole('button', { name: 'Comprado (1)' })).toHaveAttribute('aria-expanded', 'false')
    // Plegado: la fila sigue montada pero fuera del foco y del árbol de accesibilidad.
    expect(within(group).getByRole('checkbox', { name: /Pechuga de pollo/, hidden: true })).toBeChecked()
    expect(within(group).queryByRole('checkbox', { name: /Pechuga de pollo/ })).not.toBeInTheDocument()
    const store = screen.getByRole('heading', { name: 'Frutería' }).closest('section') as HTMLElement
    expect(within(store).queryByRole('checkbox', { checked: true })).not.toBeInTheDocument()
  })

  it('si todo está comprado, lo dice y deja solo el grupo «Comprado»', async () => {
    stock = data.foods.map((food, index) => item({ id: `b${index}`, foodId: food.id, quantity: 100000, listWeek: MONDAY }))
    purchases = data.foods.map((food, index) => bought(`b${index}`, { foodId: food.id, grams: 100000 }))
    setup()
    expect(await screen.findByText('Ya está todo comprado')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Carnicería' })).not.toBeInTheDocument()
  })

  it('cada tienda se pliega con su título y recuerda que está plegada', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Frutería' })
    const toggle = screen.getByRole('button', { name: /Frutería/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(rowOf('Zanahoria')).toBeVisible()

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('checkbox', { name: /Zanahoria/ })).not.toBeInTheDocument()
    // Sigue el resumen de lo que falta y las demás tiendas no se tocan.
    expect(toggle).toHaveAccessibleDescription(/^faltan \d+$/)
    expect(rowOf('Pechuga de pollo')).toBeInTheDocument()

    await user.click(toggle)
    expect(rowOf('Zanahoria')).toBeInTheDocument()
  })

  it('una tienda plegada sigue plegada al marcar en otra', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Frutería' })
    await user.click(screen.getByRole('button', { name: /Frutería/ }))
    mocks.loadShoppingStock.mockImplementation(async () =>
      ok({ extras: [], skips: [], stock: [item({ id: 'n', quantity: 5000, listWeek: MONDAY })], purchases: [bought('n')] }),
    )
    await user.click(rowOf('Pechuga de pollo'))
    await screen.findByText('Comprado (1)', {}, SETTLED)
    expect(screen.getByRole('button', { name: /Frutería/ })).toHaveAttribute('aria-expanded', 'false')
  })

  it('cada sección lleva su icono y «Mercadona» el suyo', async () => {
    setup()
    await screen.findByRole('heading', { name: 'Frutería' })
    for (const name of ['Frutería', 'Carnicería', 'Mercadona']) {
      const heading = screen.getByRole('heading', { name })
      expect(heading.querySelector('svg')).not.toBeNull()
    }
  })

  it('al plegar, el contenido deja de ser enfocable y se anima la altura', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Frutería' })
    const section = screen.getByRole('heading', { name: 'Frutería' }).closest('section') as HTMLElement
    const body = section.querySelector('[inert], .grid') as HTMLElement
    expect(body).toHaveClass('grid-rows-[1fr]')
    await user.click(screen.getByRole('button', { name: /Frutería/ }))
    expect(body).toHaveClass('grid-rows-[0fr]')
    expect(body).toHaveAttribute('inert')
    expect(body).toHaveAttribute('aria-hidden', 'true')
  })

  it('sin dieta ofrece importarla', async () => {
    data = { ...data, diets: [], dietsById: new Map() }
    setup()
    expect(await screen.findByText('No hay dieta para esta semana')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Importar dieta' })).toHaveAttribute('href', '/mas/dietas/importar')
  })

  it('una semana pasada avisa de que ya ha pasado', async () => {
    mocks.loadShoppingStatic.mockImplementation(async (_hid: string, monday: string, _today: string, scope: ListScope) => ok(staticOf(monday, '2026-12-01', scope)))
    setup('/compra?semana=2026-11-02')
    expect(await screen.findByText('La semana del 2–8 nov ya pasó')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /esta semana/i })).toHaveLength(1)
  })

  it('avisa de quien no tiene medidas y enlaza a su perfil', async () => {
    data = { ...data, measurements: [data.measurements[0]] }
    setup()
    expect(await screen.findByRole('link', { name: 'Laura' })).toHaveAttribute('href', '/mas/perfil/u2')
  })

  it('dos personas sin medidas con el mismo nombre enlazan cada una a su perfil', async () => {
    data = { ...data, measurements: [], members: data.members.map((member) => ({ ...member, displayName: 'Sin nombre' })) }
    setup()
    await screen.findAllByRole('link', { name: 'Sin nombre' })
    const links = screen.getAllByRole('link', { name: 'Sin nombre' })
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/mas/perfil/u1', '/mas/perfil/u2'])
  })

  it('si todo está en casa, dice que no falta nada', async () => {
    data = { ...data, diets: data.diets }
    stock = data.foods.map((food, index) => item({ id: `x${index}`, foodId: food.id, quantity: 100000 }))
    setup()
    expect(await screen.findByText('Nada que comprar esta semana')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Añadir a la lista' })).toHaveLength(2)
  })

  it('avisa si no se puede cargar y deja reintentar', async () => {
    mocks.loadShoppingStatic.mockResolvedValueOnce(failed('No se han podido cargar. Inténtalo de nuevo.'))
    const { user } = setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { name: 'Carnicería' })).toBeInTheDocument()
  })

  it('navega entre semanas', async () => {
    const { user, router } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(router.state.location.search).toBe('?semana=2026-11-09')
    await user.click(await screen.findByRole('button', { name: 'Esta semana' }))
    expect(router.state.location.search).toBe('?semana=2026-11-02')
  })

  it('no pinta nada sin casa', () => {
    mocks.useAuth.mockReturnValue({ status: 'signedOut' })
    setup()
    expect(mocks.loadShoppingStatic).not.toHaveBeenCalled()
  })
})

describe('ShoppingPage marcar', () => {
  it('marcar compra la cantidad propuesta con la semana de la lista y recarga solo el stock', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    mocks.loadShoppingStock.mockImplementation(async () =>
      ok({
        extras: [],
        skips: [],
        stock: [item({ id: 'n', quantity: 400, listWeek: MONDAY })],
        purchases: [bought('n', { grams: 1_000_000 })],
      }),
    )
    await user.click(rowOf('Pechuga de pollo'))

    expect(mocks.addStock).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ kind: 'purchase', foodId: FOODS.pollo.id, listWeek: MONDAY, location: 'pantry' }),
    )
    expect(await screen.findByText('Comprado (1)', {}, SETTLED)).toBeInTheDocument()
    openBought()
    expect(rowOf('Pechuga de pollo')).toBeChecked()
    expect(mocks.loadShoppingStatic).toHaveBeenCalledTimes(1)
  })

  it('desmarcar deshace cada compra de esa semana', async () => {
    stock = [item({ id: 'p1', quantity: 5000, listWeek: MONDAY }), item({ id: 'p2', quantity: 5000, listWeek: MONDAY })]
    purchases = [bought('p1'), bought('p2')]
    const { user } = setup()
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    purchases = []
    await user.click(rowOf('Pechuga de pollo'))

    expect(mocks.undoPurchase).toHaveBeenCalledTimes(2)
    expect(mocks.undoPurchase).toHaveBeenCalledWith('h1', 'p1')
    expect(mocks.undoPurchase).toHaveBeenCalledWith('h1', 'p2')
    await waitFor(() => expect(rowOf('Pechuga de pollo')).not.toBeChecked())
  })

  it('si falla, la casilla vuelve a su estado y sale el error en la fila', async () => {
    mocks.addStock.mockResolvedValue(failed('No se ha podido guardar. Inténtalo de nuevo.'))
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await user.click(rowOf('Pechuga de pollo'))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    expect(rowOf('Pechuga de pollo')).not.toBeChecked()
  })

  it('un fallo al deshacer enseña el error y recarga el stock', async () => {
    stock = [item({ id: 'p1', quantity: 5000, listWeek: MONDAY })]
    purchases = [bought('p1')]
    mocks.undoPurchase.mockResolvedValue(failed('Esa compra ya se ha tocado en el stock: ajústala desde Stock.'))
    const { user } = setup()
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    await user.click(rowOf('Pechuga de pollo'))
    expect(await screen.findByRole('alert')).toHaveTextContent('ya se ha tocado')
    expect(rowOf('Pechuga de pollo')).toBeChecked()
  })
})

describe('ShoppingPage marcar: carreras y estados', () => {
  it('al marcar, la fila baja a «Comprado», el foco pasa a la siguiente y se avisa', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    mocks.loadShoppingStock.mockImplementation(async () =>
      ok({ extras: [], skips: [], stock: [item({ id: 'n', quantity: 5000, listWeek: MONDAY })], purchases: [bought('n')] }),
    )
    await user.click(rowOf('Pechuga de pollo'))

    expect(await screen.findByText('Comprado (1)', {}, SETTLED)).toBeInTheDocument()
    // Se dice a quien usa lector de pantalla, sin aviso flotante encima de la lista.
    expect(screen.getByText('Pechuga de pollo, comprado.')).toHaveClass('sr-only')
    expect(notices()).toHaveLength(0)
    const group = screen.getByText('Comprado (1)').closest('section') as HTMLElement
    expect(within(group).getByRole('checkbox', { name: /Pechuga de pollo/, hidden: true })).toBeChecked()
    // El foco pasa a una casilla que sigue pendiente (la vecina de la fila marcada, en Mercadona).
    await waitFor(() => expect(document.activeElement).toHaveAttribute('type', 'checkbox'))
    const focused = document.activeElement as HTMLInputElement
    expect(focused.checked).toBe(false)
    expect(focused.closest('[inert]')).toBeNull()
    expect(focused.closest('section')).toHaveAccessibleName('Mercadona')
  })

  it('al desmarcar, la fila vuelve a su tienda y recupera el foco', async () => {
    stock = [item({ id: 'p1', quantity: 5000, listWeek: MONDAY })]
    purchases = [bought('p1')]
    const { user } = setup()
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    purchases = []
    stock = []
    await user.click(rowOf('Pechuga de pollo'))
    await screen.findByRole('heading', { name: 'Carnicería' })
    expect(screen.getByText('Pechuga de pollo vuelve a la lista.')).toHaveClass('sr-only')
    await waitFor(() => expect(rowOf('Pechuga de pollo')).toHaveFocus())
  })

  it('no le quita el foco a quien ya está en otra fila', async () => {
    const pending = deferred<ReturnType<typeof ok>>()
    mocks.addStock.mockReturnValueOnce(pending.promise)
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await user.click(rowOf('Pechuga de pollo'))
    const other = rowOf('Zanahoria')
    other.focus()
    mocks.loadShoppingStock.mockImplementation(async () =>
      ok({ extras: [], skips: [], stock: [item({ id: 'n', quantity: 5000, listWeek: MONDAY })], purchases: [bought('n')] }),
    )
    pending.resolve(ok('new'))
    await screen.findByText('Comprado (1)', {}, SETTLED)
    expect(other).toHaveFocus()
  })

  it('marcar no saca aviso con «Deshacer»: se desmarca tocando de nuevo', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    mocks.loadShoppingStock.mockImplementation(async () =>
      ok({ extras: [], skips: [], stock: [item({ id: 'n', quantity: 5000, listWeek: MONDAY })], purchases: [bought('n')] }),
    )
    await user.click(rowOf('Pechuga de pollo'))
    await screen.findByText('Comprado (1)', {}, SETTLED)
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()

    mocks.loadShoppingStock.mockImplementation(async () => ok({ extras: [], skips: [], stock: [], purchases: [], presence }))
    openBought()
    await user.click(rowOf('Pechuga de pollo'))
    expect(mocks.undoPurchase).toHaveBeenCalledWith('h1', 'n')
    expect(await screen.findByRole('heading', { name: 'Carnicería' })).toBeInTheDocument()
  })

  it('si falla la compra, la fila vuelve a su tienda y el aviso desaparece', async () => {
    mocks.addStock.mockResolvedValue(failed('No se ha podido guardar. Inténtalo de nuevo.'))
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await user.click(rowOf('Pechuga de pollo'))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    expect(screen.getByRole('heading', { name: 'Carnicería' })).toBeInTheDocument()
    expect(notices()).toHaveLength(0)
  })

  it('si falla desmarcar, «Comprado» se abre para enseñar el error', async () => {
    stock = [item({ id: 'p1', quantity: 5000, listWeek: MONDAY })]
    purchases = [bought('p1', { touched: true })]
    const { user } = setup()
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    await user.click(rowOf('Pechuga de pollo'))
    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: /^Comprado \(\d+\)$/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('las filas de «Comprado» dicen de qué tienda vienen y no repiten las notas', async () => {
    stock = [item({ id: 'b', quantity: 5000, listWeek: MONDAY })]
    purchases = [bought('b')]
    setup()
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    // La tienda se ve (y se cambia) en su selector, no como dato aparte.
    expect(detailsOf('Pechuga de pollo')).toEqual([])
    const store = within(liOf('Pechuga de pollo')).getByRole('group', { name: 'Dónde se compra' })
    expect(within(store).getByRole('button', { name: 'Carnicería' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('ignora una recarga vieja que llega después de otra más nueva', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    const first = deferred<ReturnType<typeof ok>>()
    const second = deferred<ReturnType<typeof ok>>()
    mocks.loadShoppingStock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    await user.click(rowOf('Pechuga de pollo'))
    await user.click(rowOf('Zanahoria'))
    await waitFor(() => expect(mocks.loadShoppingStock).toHaveBeenCalledTimes(3))

    const both = ok({
      extras: [],
      skips: [],
      stock: [
        item({ id: 'a', quantity: 5000, listWeek: MONDAY }),
        item({ id: 'z', foodId: FOODS.zanahoria.id, quantity: 5000, listWeek: MONDAY }),
      ],
      purchases: [bought('a'), bought('z', { foodId: FOODS.zanahoria.id })],
    })
    second.resolve(both)
    // La respuesta vieja solo trae el pollo: no debe deshacer lo que ya se ve.
    first.resolve(ok({ extras: [], skips: [], stock: [item({ id: 'a', quantity: 5000, listWeek: MONDAY })], purchases: [bought('a')] }))
    await screen.findByText(/^Comprado \(2\)$/)
    openBought()
    await waitFor(() => expect(rowOf('Zanahoria')).toBeChecked())
    await waitFor(() => expect(mocks.loadShoppingStock).toHaveBeenCalledTimes(3))
    expect(rowOf('Zanahoria')).toBeChecked()
    expect(rowOf('Pechuga de pollo')).toBeChecked()
  })

  it('un doble clic solo hace una compra', async () => {
    const pending = deferred<ReturnType<typeof ok>>()
    mocks.addStock.mockReturnValue(pending.promise)
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await user.dblClick(rowOf('Pechuga de pollo'))
    expect(mocks.addStock).toHaveBeenCalledTimes(1)
    pending.resolve(ok('new'))
    await waitFor(() => expect(mocks.loadShoppingStock).toHaveBeenCalledTimes(2))
  })

  it('la fila se queda marcada en su sitio mientras guarda y, pasada la espera, baja y el foco pasa a otra casilla', async () => {
    const pending = deferred<ReturnType<typeof ok>>()
    mocks.addStock.mockReturnValue(pending.promise)
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    mocks.loadShoppingStock.mockImplementation(async () => ok({ extras: [], skips: [], stock: [item({ id: 'n', quantity: 5000, listWeek: MONDAY })], purchases: [bought('n')] }))
    rowOf('Pechuga de pollo').focus()
    await user.keyboard(' ')

    expect(rowOf('Pechuga de pollo')).toBeChecked()
    expect(rowOf('Pechuga de pollo')).toHaveFocus()
    expect(screen.queryByText(/^Comprado \(\d+\)$/)).not.toBeInTheDocument()
    pending.resolve(ok('new'))
    await waitFor(() => expect(mocks.loadShoppingStock).toHaveBeenCalledTimes(2))
    // Marcada pero aún en la tienda: la espera no ha acabado.
    expect(screen.queryByText(/^Comprado \(\d+\)$/)).not.toBeInTheDocument()

    expect(await screen.findByText('Comprado (1)', {}, SETTLED)).toBeInTheDocument()
    expect(document.activeElement).toHaveAttribute('type', 'checkbox')
    expect(document.activeElement).not.toBe(screen.getByRole('checkbox', { name: /Pechuga de pollo/, hidden: true }))
    expect(screen.getByText('Pechuga de pollo, comprado.')).toBeInTheDocument()
  })

  it('desmarcar durante la espera cancela el bajado: la fila nunca llega a «Comprado»', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    mocks.loadShoppingStock.mockImplementation(async () => ok({ extras: [], skips: [], stock: [item({ id: 'n', quantity: 5000, listWeek: MONDAY })], purchases: [bought('n')] }))
    await user.click(rowOf('Pechuga de pollo'))
    await waitFor(() => expect(mocks.addStock).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(rowOf('Pechuga de pollo')).not.toHaveAttribute('aria-disabled', 'true'))
    expect(screen.queryByText(/^Comprado \(\d+\)$/)).not.toBeInTheDocument()

    mocks.loadShoppingStock.mockImplementation(async () => ok({ extras: [], skips: [], stock, purchases, presence }))
    await user.click(rowOf('Pechuga de pollo'))
    await waitFor(() => expect(mocks.undoPurchase).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(screen.queryByText(/^Comprado \(\d+\)$/)).not.toBeInTheDocument()
    expect(screen.queryByText('Pechuga de pollo, comprado.')).not.toBeInTheDocument()
    expect(rowOf('Pechuga de pollo')).not.toBeChecked()
  })

  it('«Por qué» tiene su propio botón, aparte del ajuste, y dice la cuenta con sus comidas', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    expect(screen.queryByText('A comprar')).not.toBeInTheDocument()

    const button = screen.getByRole('button', { name: 'Por qué esa cantidad de Pechuga de pollo' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    const panel = screen.getByRole('group', { name: /^Por qué .* de Pechuga de pollo$/ })
    expect(panel).toHaveFocus()
    expect(within(panel).getByText('A comprar')).toBeInTheDocument()
    expect(within(panel).getAllByText(/· Almuerzo/).length).toBeGreaterThan(0)
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()

    // Solo un panel a la vez: abrir el ajuste reemplaza a la cuenta.
    await user.click(screen.getByRole('button', { name: 'Ajustar Pechuga de pollo' }))
    expect(screen.queryByText('A comprar')).not.toBeInTheDocument()
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByLabelText('Cantidad')).toBeInTheDocument()
  })

  it('desde la cantidad, «Por qué N g» cambia el editor por la cuenta y cerrar devuelve el foco a la cantidad', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    const amount = screen.getByRole('button', { name: 'Cambiar la cantidad de Pechuga de pollo' })
    const figure = amount.textContent!.replace(/\s+/g, ' ').trim()
    await user.click(amount)
    await user.click(screen.getByRole('button', { name: `Por qué ${figure}` }))
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: `Cerrar: Por qué ${figure} de Pechuga de pollo` }))
    expect(screen.queryByText('A comprar')).not.toBeInTheDocument()
    expect(amount).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Por qué esa cantidad de Pechuga de pollo' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByText('A comprar')).not.toBeInTheDocument()
    expect(amount).toHaveFocus()
  })

  it('la cuenta no se cierra sola por tiempo', async () => {
    setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    vi.useFakeTimers({ shouldAdvanceTime: false, toFake: ['setTimeout', 'clearTimeout'] })
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Por qué esa cantidad de Pechuga de pollo' }))
      act(() => void vi.advanceTimersByTime(61000))
      expect(screen.getByText('A comprar')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  describe('¿Cuánto trae el paquete?', () => {
    const open = async () => {
      data = { ...data, foods: data.foods.map((food) => (food.id === FOODS.pollo.id ? { ...food, store: 'mercadona' as const, location: 'pantry' as const } : food)) }
      const view = setup()
      await screen.findByRole('checkbox', { name: /Pechuga de pollo/ })
      await view.user.click(screen.getByRole('button', { name: 'Por qué esa cantidad de Pechuga de pollo' }))
      return view
    }
    const pollo = () => data.foods.find((food) => food.id === FOODS.pollo.id)!
    const input = () => screen.getByRole('textbox', { name: 'Gramos que trae el paquete de Pechuga de pollo' })

    it('guarda el paquete en la ficha y la fila pasa a paquetes', async () => {
      const saved = () => ({ ...pollo(), units: [{ id: 'u-p', name: 'paquete', grams: 5000 }], purchaseUnitId: 'u-p' })
      const { user } = await open()
      mocks.fetchFood.mockResolvedValueOnce(ok(pollo())).mockResolvedValueOnce(ok(saved()))
      mocks.saveFood.mockResolvedValue(ok(FOODS.pollo.id))

      await user.type(input(), '5000')
      await user.click(screen.getByRole('button', { name: 'Guardar' }))

      expect(mocks.saveFood).toHaveBeenCalledWith(
        'h1',
        expect.objectContaining({
          food: expect.objectContaining({ id: FOODS.pollo.id, purchase_unit: 'paquete', purchase_step_g: null, default_store: 'mercadona' }),
          units: [{ name: 'paquete', grams: 5000 }],
        }),
      )
      expect(await screen.findByText('Guardado en la ficha del alimento')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Cambiar la cantidad de Pechuga de pollo' })).toHaveTextContent(/paquetes?/)
      expect(screen.getByText(/traen? \d+ g$/)).toBeInTheDocument()
    })

    it('si falla, lo dice en el sitio y conserva lo escrito', async () => {
      const { user } = await open()
      mocks.fetchFood.mockResolvedValue(ok(pollo()))
      mocks.saveFood.mockResolvedValue(failed('No se ha podido guardar.'))

      await user.type(input(), '500')
      await user.click(screen.getByRole('button', { name: 'Guardar' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
      expect(input()).toHaveValue('500')
    })
  })

  it.each(['Ajustar', 'Detalles'])('«%s» no se cierra solo por tiempo', async (action) => {
    setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    vi.useFakeTimers({ shouldAdvanceTime: false, toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const button = screen.getByRole('button', { name: `${action} de Pechuga de pollo`.replace('Ajustar de', 'Ajustar') })
      fireEvent.click(button)
      act(() => void vi.advanceTimersByTime(61000))
      expect(button).toHaveAttribute('aria-expanded', 'true')
    } finally {
      vi.useRealTimers()
    }
  })

  it('tocar otra vez la cantidad cierra el editor', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    const amount = screen.getByRole('button', { name: 'Cambiar la cantidad de Pechuga de pollo' })
    await user.click(amount)
    expect(screen.getByLabelText('Cantidad')).toBeInTheDocument()
    await user.click(amount)
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()
  })

  it('el editor deja solo lo de comprar: la tienda y el cambio de alimento van en «Detalles»', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await openAdjust(user, 'Pechuga de pollo')
    const editor = screen.getByRole('group', { name: 'Ajuste de Pechuga de pollo' })
    expect(within(editor).queryByRole('group', { name: 'Dónde se compra' })).not.toBeInTheDocument()
    expect(within(editor).queryByRole('button', { name: 'Cambiar este alimento en la dieta' })).not.toBeInTheDocument()
    expect(within(editor).queryByText(/^Va a/)).not.toBeInTheDocument()

    await openDetails(user, 'Pechuga de pollo')
    const details = screen.getByRole('group', { name: 'Detalles de Pechuga de pollo' })
    expect(within(details).getByRole('group', { name: 'Dónde se compra' })).toBeInTheDocument()
    expect(within(details).getByRole('button', { name: 'Cambiar este alimento en la dieta' })).toBeInTheDocument()
  })

  it('una fila sin datos también tiene «Detalles», para cambiar la tienda', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await openDetails(user, 'Zanahoria')
    const details = screen.getByRole('group', { name: 'Detalles de Zanahoria' })
    expect(details.querySelector('dl')).toBeNull()
    expect(within(details).getByRole('group', { name: 'Dónde se compra' })).toBeInTheDocument()
  })


  it('tocar el nombre de la fila marca, sin apuntar a la casilla', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    // Nombre y casilla comparten `label`, que llena la fila: en el navegador, tocar cualquier punto suyo la marca
    // (happy-dom solo reenvía el clic dado al propio `label`; el toque en el nombre lo cubre el E2E).
    const label = within(liOf('Pechuga de pollo')).getByText('Pechuga de pollo').closest('label') as HTMLLabelElement
    expect(label).toContainElement(rowOf('Pechuga de pollo'))
    await user.click(label)

    await waitFor(() => expect(mocks.addStock).toHaveBeenCalledTimes(1))
  })

  it('tocar la cantidad abre el editor sin comprar nada, y Escape devuelve el foco a la cantidad', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    const amount = screen.getByRole('button', { name: 'Cambiar la cantidad de Pechuga de pollo' })
    await user.click(amount)

    expect(amount).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Cantidad')).toBeInTheDocument()
    expect(mocks.addStock).not.toHaveBeenCalled()
    expect(rowOf('Pechuga de pollo')).not.toBeChecked()

    await user.keyboard('{Escape}')
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()
    expect(amount).toHaveFocus()
  })

  it('si la compra se hizo y la recarga falla, la fila queda marcada y sale el aviso general', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    mocks.loadShoppingStock.mockResolvedValueOnce(failed('No se han podido cargar. Inténtalo de nuevo.'))
    await openAdjust(user, 'Pechuga de pollo')
    await user.click(screen.getByRole('button', { name: 'Comprado' }))

    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()
    openBought()
    expect(rowOf('Pechuga de pollo')).toBeChecked()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('desmarcar con una compra tocada no deshace ninguna y enlaza a Stock', async () => {
    purchases = [bought('p1'), bought('p2', { grams: 2000, touched: true })]
    stock = [item({ id: 'p1', quantity: 5000, listWeek: MONDAY }), item({ id: 'p2', quantity: 2000, listWeek: MONDAY })]
    const { user } = setup()
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    await user.click(rowOf('Pechuga de pollo'))
    expect(mocks.undoPurchase).not.toHaveBeenCalled()
    expect(await screen.findByRole('alert')).toHaveTextContent('Esa compra ya se ha tocado en el stock')
    expect(screen.getByRole('link', { name: 'ajústala en Stock' })).toHaveAttribute('href', '/stock')
    expect(rowOf('Pechuga de pollo')).toBeChecked()
  })

  it('una compra abierta o movida tampoco se deshace', async () => {
    purchases = [bought('p1', { touched: true })]
    stock = [item({ id: 'p1', quantity: 5000, listWeek: MONDAY })]
    const { user } = setup()
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    await user.click(rowOf('Pechuga de pollo'))
    expect(mocks.undoPurchase).not.toHaveBeenCalled()
  })

  it('con varias compras y un fallo en medio, deshace el resto y dice cuántas', async () => {
    const small = { grams: 2000 }
    purchases = [bought('p1', small), bought('p2', small), bought('p3', small)]
    stock = purchases.map((purchase) => item({ id: purchase.itemId, quantity: 2000, listWeek: MONDAY }))
    mocks.undoPurchase
      .mockResolvedValueOnce(ok(null))
      .mockResolvedValueOnce(failed('Esa compra ya se ha tocado en el stock: ajústala desde Stock.'))
      .mockResolvedValueOnce(ok(null))
    const { user } = setup()
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    await user.click(rowOf('Pechuga de pollo'))
    expect(mocks.undoPurchase).toHaveBeenCalledTimes(3)
    expect(await screen.findByRole('alert')).toHaveTextContent('Se han deshecho 2 de 3 compras.')
    expect(screen.getByRole('link', { name: 'ajústala en Stock' })).toBeInTheDocument()
  })
})

describe('ShoppingPage editor de la fila', () => {
  it('en una fila comprada ofrece «Comprar más»', async () => {
    stock = [item({ id: 'b', quantity: 5000, listWeek: MONDAY })]
    purchases = [bought('b')]
    const { user } = setup()
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    await openAdjust(user, 'Pechuga de pollo')
    expect(screen.queryByRole('button', { name: 'Comprado' })).not.toBeInTheDocument()
    // A peso no se precarga el paso de compra (issue 305): la cantidad la pone quien compra.
    expect(screen.getByLabelText('Cantidad')).toHaveValue('')
    await user.type(screen.getByLabelText('Cantidad'), '500')
    await user.click(screen.getByRole('button', { name: 'Comprar más' }))
    expect(mocks.addStock).toHaveBeenCalledWith('h1', expect.objectContaining({ kind: 'purchase', foodId: FOODS.pollo.id, quantity: 500 }))
  })

  it('Escape cierra el editor y devuelve el foco al botón', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    const gear = await openAdjust(user, 'Pechuga de pollo')
    await user.keyboard('{Escape}')
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()
    expect(gear).toHaveFocus()
    // También con el foco dentro del editor.
    await user.click(gear)
    await user.click(screen.getByLabelText('Cantidad'))
    await user.keyboard('{Escape}')
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()
    expect(gear).toHaveFocus()
  })

  it('el error de la fila se borra al cerrar el editor', async () => {
    mocks.addStock.mockResolvedValue(failed('No se ha podido guardar. Inténtalo de nuevo.'))
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    const gear = await openAdjust(user, 'Pechuga de pollo')
    await user.click(screen.getByRole('button', { name: 'Comprado' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    await user.click(gear)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('compra otra cantidad en otro sitio', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await openAdjust(user, 'Pechuga de pollo')
    const quantity = screen.getByLabelText('Cantidad')
    await user.clear(quantity)
    await user.type(quantity, '2')
    await user.click(screen.getByRole('button', { name: 'Congelador' }))
    await user.click(screen.getByRole('button', { name: 'Comprado' }))

    expect(mocks.addStock).toHaveBeenCalledWith('h1', {
      kind: 'purchase',
      foodId: FOODS.pollo.id,
      quantity: 2,
      location: 'freezer',
      listWeek: MONDAY,
    })
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()
  })

  it('una fila con envase de producto ofrece ese envase y compra sus gramos reales', async () => {
    const paquete = {
      id: '1', name: 'Pollo en paquete', packaging: 'Paquete', thumbnailUrl: null, sizeFormat: 'kg' as const,
      unitSize: 1, totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null,
    }
    data = { ...data, foods: data.foods.map((food) => (food.id === FOODS.pollo.id ? { ...food, mercadonaProduct: paquete } : food)) }
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await openAdjust(user, 'Pechuga de pollo')
    expect(unitChip()).toHaveTextContent('Paquete')
    const quantity = screen.getByLabelText('Cantidad')
    await user.clear(quantity)
    await user.type(quantity, '1')
    await user.click(screen.getByRole('button', { name: 'Comprado' }))
    expect(mocks.addStock).toHaveBeenCalledWith('h1', expect.objectContaining({ foodId: FOODS.pollo.id, quantity: 1000 }))
  })

  it('con una unidad propia del mismo nombre y otros gramos, el editor compra los gramos del envase', async () => {
    const bandeja = { id: 'u-b', name: 'Bandeja', grams: 300 }
    const filetes = {
      id: '2787', name: 'Filetes', packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg' as const,
      unitSize: 0.52, totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null,
    }
    data = {
      ...data,
      foods: data.foods.map((food) => (food.id === FOODS.pollo.id ? { ...food, units: [bandeja], mercadonaProduct: filetes } : food)),
    }
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await openAdjust(user, 'Pechuga de pollo')
    expect(unitChip()).toHaveTextContent('Bandeja de 520 g')
    const quantity = screen.getByLabelText('Cantidad')
    await user.clear(quantity)
    await user.type(quantity, '2')
    expect(screen.getByText('= 1.040 g')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Comprado' }))
    expect(mocks.addStock).toHaveBeenCalledWith('h1', expect.objectContaining({ foodId: FOODS.pollo.id, quantity: 1040 }))
  })

  it('el editor dice los gramos de la unidad elegida y lo oculta en gramos', async () => {
    const paquete = {
      id: '1', name: 'Pollo en paquete', packaging: 'Paquete', thumbnailUrl: null, sizeFormat: 'kg' as const,
      unitSize: 0.58, totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null,
    }
    data = { ...data, foods: data.foods.map((food) => (food.id === FOODS.pollo.id ? { ...food, mercadonaProduct: paquete } : food)) }
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await openAdjust(user, 'Pechuga de pollo')
    const quantity = screen.getByLabelText('Cantidad')
    await user.clear(quantity)
    await user.type(quantity, '2')
    expect(screen.getByText('= 1.160 g')).toHaveClass('tabular-nums', 'text-muted-foreground')
    await user.clear(quantity)
    await user.type(quantity, '3')
    expect(screen.getByText('= 1.740 g')).toBeInTheDocument()
    await chooseUnit(user, /^Gramos/)
    expect(screen.queryByText(/^= /)).not.toBeInTheDocument()
  })

  it('no deja comprar una cantidad vacía', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await openAdjust(user, 'Pechuga de pollo')
    await user.clear(screen.getByLabelText('Cantidad'))
    await user.click(screen.getByRole('button', { name: 'Comprado' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('mayor que 0')
    expect(mocks.addStock).not.toHaveBeenCalled()
  })

  it('con 0 en el editor, la casilla tampoco compra la cantidad de la lista (issue 308)', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await openAdjust(user, 'Pechuga de pollo')
    await user.clear(screen.getByLabelText('Cantidad'))
    await user.type(screen.getByLabelText('Cantidad'), '0')
    await user.click(screen.getByRole('checkbox', { name: /Pechuga de pollo/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('mayor que 0')
    expect(screen.getByRole('checkbox', { name: /Pechuga de pollo/ })).not.toBeChecked()
    expect(mocks.addStock).not.toHaveBeenCalled()
  })

  it('con el editor abierto, la casilla compra lo escrito (issue 308)', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await openAdjust(user, 'Pechuga de pollo')
    await user.clear(screen.getByLabelText('Cantidad'))
    await user.type(screen.getByLabelText('Cantidad'), '2')
    await user.click(screen.getByRole('checkbox', { name: /Pechuga de pollo/ }))
    await waitFor(() => expect(mocks.addStock).toHaveBeenCalledTimes(1))
    expect(mocks.addStock.mock.calls[0][1]).toMatchObject({ kind: 'purchase', quantity: 2 })
  })

  it('el botón informa de si el editor está desplegado', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    const toggle = screen.getByRole('button', { name: 'Ajustar Pechuga de pollo' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
  })
})

describe('ShoppingPage hasta el final de la dieta', () => {
  const WEEK1 = '2026-10-26'
  const WEEK2 = '2026-11-02'

  beforeEach(() => {
    vi.setSystemTime(new Date(2026, 9, 28, 12))
    today = '2026-10-28'
    // Dieta de 2 semanas (hoy es la 1) y la zanahoria se compra en su semana.
    const base = withStores(dayData())
    data = {
      ...base,
      diets: base.diets.map((diet) => ({ ...diet, rotationWeeks: 2 as const })),
      foods: base.foods.map((food) => (food.id === FOODS.zanahoria.id ? { ...food, keeping: 'weekly' as const } : food)),
    }
  })

  const weekGroup = () => screen.getByRole('heading', { name: 'Compra de la semana 2' }).closest('section') as HTMLElement

  it('enseña el selector y «Compra de la semana 2» con lo que se compra en su semana', async () => {
    setup(`/compra?semana=${WEEK1}`)
    expect(await screen.findByRole('heading', { name: 'Compra de la semana 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Toda la dieta' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('26 oct – 8 nov')).toBeInTheDocument()
    expect(within(weekGroup()).getByRole('checkbox', { name: /Zanahoria/ })).toBeInTheDocument()
    expect(within(weekGroup()).queryByRole('checkbox', { name: /Pechuga de pollo/ })).not.toBeInTheDocument()
    // Lo que se congela va entero al grupo principal.
    expect(rowOf('Pechuga de pollo')).toBeInTheDocument()
    expect(screen.getByText((_, element) => element?.tagName === 'P' && /^2–8 nov · se compra esa semana/.test(element.textContent ?? ''))).toBeInTheDocument()
  })

  it('marcar una fila de la semana 2 compra con su lunes como semana de compra', async () => {
    const { user } = setup(`/compra?semana=${WEEK1}`)
    await screen.findByRole('heading', { name: 'Compra de la semana 2' })
    await user.click(within(weekGroup()).getByRole('checkbox', { name: /Zanahoria/ }))
    expect(mocks.addStock).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ kind: 'purchase', foodId: FOODS.zanahoria.id, listWeek: WEEK2 }),
    )
  })

  it('el mismo alimento en el grupo principal y en la semana 2: marcar uno no marca el otro', async () => {
    purchases = [bought('z2', { foodId: FOODS.zanahoria.id, listWeek: WEEK2, grams: 5000 })]
    stock = [item({ id: 'z2', foodId: FOODS.zanahoria.id, quantity: 5000, listWeek: WEEK2, location: 'fridge' })]
    setup(`/compra?semana=${WEEK1}`)
    await screen.findByText('Comprado (1)', {}, SETTLED)
    openBought()
    // La de la semana 2 está comprada; la del grupo principal sigue pendiente.
    expect(screen.queryByRole('heading', { name: 'Compra de la semana 2' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('checkbox', { name: /Zanahoria/ })).toHaveLength(2)
    const frutería = screen.getByRole('heading', { name: 'Frutería' }).closest('section') as HTMLElement
    expect(within(frutería).getByRole('checkbox', { name: /Zanahoria/ })).not.toBeChecked()
  })

  it('desmarcar la de la semana 2 solo deshace las compras de esa semana de compra', async () => {
    purchases = [
      bought('z1', { foodId: FOODS.zanahoria.id, listWeek: WEEK1, grams: 5000 }),
      bought('z2', { foodId: FOODS.zanahoria.id, listWeek: WEEK2, grams: 5000 }),
    ]
    stock = [
      item({ id: 'z1', foodId: FOODS.zanahoria.id, quantity: 5000, listWeek: WEEK1 }),
      item({ id: 'z2', foodId: FOODS.zanahoria.id, quantity: 5000, listWeek: WEEK2 }),
    ]
    const { user } = setup(`/compra?semana=${WEEK1}`)
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    const [, second] = screen.getAllByRole('checkbox', { name: /Zanahoria/ })
    await user.click(second)
    await waitFor(() => expect(mocks.undoPurchase).toHaveBeenCalledTimes(1))
    expect(mocks.undoPurchase).toHaveBeenCalledWith('h1', expect.stringMatching(/^z[12]$/))
  })

  it('el pollo comprado desde la lista de la semana 2 sale marcado y desmarcarlo deshace esa compra', async () => {
    purchases = [bought('p2', { listWeek: WEEK2, grams: 100000 })]
    stock = [item({ id: 'p2', quantity: 100000, listWeek: WEEK2 })]
    const { user } = setup(`/compra?semana=${WEEK1}`)
    await screen.findByText(/^Comprado \(\d+\)$/)
    openBought()
    expect(rowOf('Pechuga de pollo')).toBeChecked()
    await user.click(rowOf('Pechuga de pollo'))
    await waitFor(() => expect(mocks.undoPurchase).toHaveBeenCalledWith('h1', 'p2'))
  })

  it('?alcance=semana deja la lista de 7 días y sin grupos de semana', async () => {
    setup(`/compra?semana=${WEEK1}&alcance=semana`)
    expect(await screen.findByRole('heading', { name: 'Carnicería' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Compra de la semana/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Esta semana' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('26 oct – 1 nov')).toBeInTheDocument()
    expect(mocks.loadShoppingStatic).toHaveBeenCalledWith('h1', WEEK1, '2026-10-28', 'week')
  })

  it('cambiar el alcance recarga la lista y lo deja en la URL', async () => {
    const { user, router } = setup(`/compra?semana=${WEEK1}`)
    await screen.findByRole('heading', { name: 'Compra de la semana 2' })
    await user.click(screen.getByRole('button', { name: 'Esta semana' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Compra de la semana 2' })).not.toBeInTheDocument())
    expect(router.state.location.search).toContain('alcance=semana')
    expect(mocks.loadShoppingStock).toHaveBeenLastCalledWith('h1', [WEEK1])
  })

  it('el alcance elegido se recuerda y, sin alcance en la URL, se usa el recordado', async () => {
    const first = setup(`/compra?semana=${WEEK1}`)
    await screen.findByRole('heading', { name: 'Compra de la semana 2' })
    await first.user.click(screen.getByRole('button', { name: 'Esta semana' }))
    await screen.findByRole('heading', { name: 'Carnicería' })
    act(() => first.router.dispose())
    document.body.innerHTML = ''

    setup(`/compra?semana=${WEEK1}`)
    expect(await screen.findByRole('heading', { name: 'Carnicería' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Esta semana' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('heading', { name: /Compra de la semana/ })).not.toBeInTheDocument()
  })

  it('un alcance en la URL manda sobre el recordado', async () => {
    sessionStorage.setItem('app:shopping:scope', '"week"')
    setup(`/compra?semana=${WEEK1}&alcance=dieta`)
    expect(await screen.findByRole('heading', { name: 'Compra de la semana 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Toda la dieta' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('en la última semana de la vuelta no hay selector', async () => {
    today = '2026-11-03'
    vi.setSystemTime(new Date(2026, 10, 3, 12))
    setup(`/compra?semana=${WEEK2}`)
    await screen.findByRole('heading', { name: 'Carnicería' })
    expect(screen.queryByRole('group', { name: 'Alcance de la lista' })).not.toBeInTheDocument()
  })
})

describe('ShoppingPage guardar la compra', () => {
  const todays = () => bought('b', { createdAt: new Date(2026, 10, 2, 9).toISOString() })

  it('enseña «Guardar la compra (N)» solo con compras de hoy sin tocar', async () => {
    stock = [item({ id: 'b', quantity: 5000, listWeek: MONDAY })]
    purchases = [todays(), bought('old', { createdAt: new Date(2026, 10, 1, 9).toISOString() }), bought('touched', { touched: true })]
    setup()
    const link = await screen.findByRole('link', { name: 'Guardar la compra, quedan 1 por colocar' })
    expect(link).toHaveAttribute('href', `/compra/guardar?semana=${MONDAY}&alcance=dieta`)
  })

  it('el botón cuenta solo lo que falta por colocar (lo ya movido no suma)', async () => {
    stock = [item({ id: 'b', quantity: 5000, listWeek: MONDAY })]
    purchases = [todays(), bought('c', { foodId: FOODS.zanahoria.id, createdAt: new Date(2026, 10, 2, 9).toISOString(), moved: true })]
    setup()
    expect(await screen.findByRole('link', { name: 'Guardar la compra, quedan 1 por colocar' })).toBeInTheDocument()
  })

  it('con todo lo de hoy ya movido sigue enseñando el botón, sin contador', async () => {
    purchases = [todays()].map((purchase) => ({ ...purchase, moved: true }))
    setup()
    const link = await screen.findByRole('link', { name: 'Guardar la compra, todo en su sitio' })
    expect(link).toHaveTextContent(/^Guardar la compra$/)
  })

  it('el botón es el verde de guardar, va en el pie fijo y es uno solo aunque no quede nada por comprar', async () => {
    stock = [item({ id: 'b', quantity: 5000, listWeek: MONDAY })]
    purchases = [todays()]
    setup()
    const link = await screen.findByRole('link', { name: /Guardar la compra/ })
    expect(link).toHaveClass('bg-primary')
    expect(link.closest('[data-save-bar]')).not.toBeNull()
    expect(screen.getAllByRole('link', { name: /Guardar la compra/ })).toHaveLength(1)
  })

  it('al deshacer la última compra de hoy el botón desaparece', async () => {
    stock = [item({ id: 'b', quantity: 5000, listWeek: MONDAY })]
    purchases = [todays()]
    const { user } = setup()
    await screen.findByRole('link', { name: /Guardar la compra/ })
    stock = []
    purchases = []
    openBought()
    await user.click(await screen.findByRole('checkbox', { name: /Pechuga de pollo/ }))
    await waitFor(() => expect(screen.queryByRole('link', { name: /Guardar la compra/ })).not.toBeInTheDocument())
  })

  it('no enseña el botón si no hay compras de hoy', async () => {
    purchases = [bought('old', { createdAt: new Date(2026, 10, 1, 9).toISOString() })]
    setup()
    await screen.findByText('2–8 nov')
    expect(screen.queryByRole('link', { name: /Guardar la compra/ })).not.toBeInTheDocument()
  })
})

describe('ShoppingPage: filas «hay / no hay»', () => {
  const asPresence = () => {
    data = {
      ...data,
      foods: data.foods.map((food) =>
        food.id === FOODS.zanahoria.id ? { ...food, stockMode: 'presence' as const } : food,
      ),
    }
  }
  const have = (listWeek: string | null) =>
    new Map([[FOODS.zanahoria.id, { foodId: FOODS.zanahoria.id, inStock: true, listWeek }]])

  it('va sin cantidad ni editor y marcarla apunta que hay con la semana de la lista', async () => {
    asPresence()
    const { user } = setup()
    const box = await screen.findByRole('checkbox', { name: /Zanahoria/ })
    expect(detailsOf('Zanahoria')).toEqual([])
    expect(screen.queryByRole('button', { name: 'Ajustar Zanahoria' })).not.toBeInTheDocument()

    await user.click(box)

    expect(mocks.setFoodPresence).toHaveBeenCalledWith('h1', FOODS.zanahoria.id, true, MONDAY)
    expect(mocks.addStock).not.toHaveBeenCalled()
  })

  it('no tiene «Por qué»: va sin cantidad', async () => {
    asPresence()
    setup()
    await screen.findByRole('checkbox', { name: /Zanahoria/ })

    expect(screen.queryByRole('button', { name: 'Por qué esa cantidad de Zanahoria' })).not.toBeInTheDocument()
  })

  it('con piezas de orientación, las dice en «Detalles»', async () => {
    asPresence()
    data = {
      ...data,
      foods: data.foods.map((food) =>
        food.id === FOODS.zanahoria.id ? { ...food, units: [{ id: 'u-z', name: 'zanahoria', grams: 80 }], portionUnitId: 'u-z' } : food,
      ),
    }
    setup()
    await screen.findByRole('checkbox', { name: /Zanahoria/ })

    expect(detailsOf('Zanahoria')?.[0]).toMatch(/^Nota: Lo que te apetezca · ≈ .*zanahoria/)
  })

  it('desmarcar lo que puso la lista apunta que no hay', async () => {
    asPresence()
    presence = have(MONDAY)
    const { user } = setup()
    await screen.findByRole('button', { name: /^Comprado \(\d+\)$/ })
    openBought()

    await user.click(rowOf('Zanahoria'))

    expect(mocks.setFoodPresence).toHaveBeenCalledWith('h1', FOODS.zanahoria.id, false, null)
    expect(mocks.undoPurchase).not.toHaveBeenCalled()
  })

  it('con «Dura en casa», «He comprado más» renueva sin apagar el «hay» y «Deshacer» devuelve la fecha', async () => {
    asPresence()
    data = { ...data, foods: data.foods.map((food) => (food.id === FOODS.zanahoria.id ? { ...food, openDays: 300 } : food)) }
    const changedAt = new Date().toISOString()
    presence = new Map([[FOODS.zanahoria.id, { foodId: FOODS.zanahoria.id, inStock: true, listWeek: null, changedAt }]])
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /Ya lo tienes en casa/ }))

    await user.click(screen.getByRole('button', { name: 'He comprado más: Zanahoria' }))
    expect(mocks.setFoodPresence).toHaveBeenLastCalledWith('h1', FOODS.zanahoria.id, true, null, null)

    await user.click(await screen.findByRole('button', { name: 'Deshacer' }))
    expect(mocks.setFoodPresence).toHaveBeenLastCalledWith('h1', FOODS.zanahoria.id, true, null, changedAt)
  })

  it('un fallo al marcar sale en la fila', async () => {
    asPresence()
    mocks.setFoodPresence.mockResolvedValue(failed('No se ha podido marcar.'))
    const { user } = setup()

    await user.click(await screen.findByRole('checkbox', { name: /Zanahoria/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido marcar.')
  })

  it('lo apuntado a mano sale en «Ya lo tienes en casa» como «Hay»', async () => {
    asPresence()
    presence = have(null)
    const { user } = setup()

    await user.click(await screen.findByRole('button', { name: /^Ya lo tienes en casa/ }))

    expect(screen.queryByRole('checkbox', { name: /Zanahoria/ })).not.toBeInTheDocument()
    expect(screen.getByText('Hay')).toBeInTheDocument()
  })
})

describe('ShoppingPage productos de la casa', () => {
  const papel = makeFood('f-papel', 'Papel higiénico', 0, 0, 0, 0, { store: 'mercadona', stockMode: 'presence', household: true })
  const product: MercadonaProduct = {
    id: '9101',
    name: 'Papel higiénico doble rollo',
    packaging: 'Paquete',
    thumbnailUrl: null,
    sizeFormat: 'ud',
    unitSize: 12,
    totalUnits: null,
    unitName: null,
    packSize: null,
    drainedWeight: null,
    approx: false,
    isPack: false,
    ean: null,
    categoryId: null,
  }
  const missing = new Map([[papel.id, { foodId: papel.id, inStock: false, listWeek: null }]])
  // El papel ya apuntado desde el principio.
  const withPaper = () => {
    data = { ...data, foods: [...data.foods, papel] }
    presence = missing
  }

  it('un producto de Mercadona que no es comida se apunta con su cantidad y queda sin marcar', async () => {
    mocks.searchMercadonaProducts.mockResolvedValue(ok([product]))
    mocks.createHouseholdItem.mockImplementation(async () => {
      presence = missing
      return ok(papel.id)
    })
    mocks.fetchFoods.mockResolvedValue(ok([...data.foods, papel]))
    const { user } = setup()

    await user.click(await screen.findByRole('button', { name: 'Añadir a la lista' }))
    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), '2 packs de papel')
    expect(screen.getByText('Cantidad: 2 packs')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: /Papel higiénico doble rollo/ }))
    await user.click(screen.getByRole('button', { name: 'Añadir a la lista' }))

    expect(mocks.searchMercadonaProducts).toHaveBeenCalledWith('papel', 'all')
    expect(mocks.createHouseholdItem).toHaveBeenCalledWith('h1', {
      name: 'Papel higiénico doble rollo',
      unit: 'pack',
      store: 'mercadona',
      productId: '9101',
      quantity: 2,
    })
    expect(mocks.fetchFoods).toHaveBeenCalledWith('h1', { withHousehold: true })
    expect(await screen.findByText('«Papel higiénico doble rollo» está en la lista.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.getByRole('checkbox', { name: /Papel higiénico/ })).not.toBeChecked()
  })

  it('un fallo al apuntarlo se dice y no toca la lista', async () => {
    mocks.searchMercadonaProducts.mockResolvedValue(ok([product]))
    mocks.createHouseholdItem.mockResolvedValue(failed('Ese producto de Mercadona ya no está en la copia. Busca otro.'))
    const { user } = setup()

    await user.click(await screen.findByRole('button', { name: 'Añadir a la lista' }))
    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'papel')
    await user.click(await screen.findByRole('button', { name: /Papel higiénico doble rollo/ }))
    await user.click(screen.getByRole('button', { name: 'Añadir a la lista' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('ya no está en la copia')
    expect(mocks.fetchFoods).not.toHaveBeenCalled()
  })

  it('«Crear a mano» ofrece dos tarjetas sin elegir y «Otra cosa de casa» se queda en la hoja', async () => {
    mocks.searchMercadonaProducts.mockResolvedValue(ok([]))
    mocks.createHouseholdItem.mockResolvedValue(ok(papel.id))
    mocks.fetchFoods.mockResolvedValue(ok([...data.foods, papel]))
    const { user } = setup()

    await user.click(await screen.findByRole('button', { name: 'Añadir a la lista' }))
    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), '3 rollos de bayeta')
    await user.click(screen.getByRole('button', { name: /^Crear «bayeta» a mano/ }))

    expect(screen.getByRole('button', { name: /^Un alimento/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: /^Otra cosa de casa/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Elige qué es' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: /^Otra cosa de casa/ }))
    expect(screen.getByRole('button', { name: 'Mercadona' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'Frutería' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'rollo' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Otra' }))
    await user.click(screen.getByRole('button', { name: 'Uno más' }))
    await user.click(screen.getByRole('button', { name: 'Añadir a la lista' }))

    expect(mocks.createHouseholdItem).toHaveBeenCalledWith('h1', { name: 'Bayeta', unit: 'rollo', store: 'other', productId: null, quantity: 4 })
    expect(await screen.findByText('«Bayeta» está en la lista.')).toBeInTheDocument()
  })

  it('un producto de casa parecido sale arriba y tocarlo lo apunta con la cantidad escrita', async () => {
    withPaper()
    presence = new Map([[papel.id, { foodId: papel.id, inStock: true, listWeek: null }]])
    mocks.searchMercadonaProducts.mockResolvedValue(ok([]))
    mocks.markHouseholdMissing.mockResolvedValue({ data: null, error: null })
    mocks.fetchFoods.mockResolvedValue(ok(data.foods))
    const { user } = setup()

    await user.click(await screen.findByRole('button', { name: 'Añadir a la lista' }))
    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), '2 papel')
    await user.click(await screen.findByRole('button', { name: 'Añadir Papel higiénico a la lista' }))

    expect(mocks.markHouseholdMissing).toHaveBeenCalledWith('h1', papel.id, 2)
    expect(await screen.findByText('«Papel higiénico» está en la lista.')).toBeInTheDocument()
  })

  it('la cantidad de la fila se ve con su unidad y se cambia desde ella', async () => {
    withPaper()
    presence = new Map([[papel.id, { foodId: papel.id, inStock: false, listWeek: null, wantQty: 2 }]])
    data = { ...data, foods: data.foods.map((food) => (food.id === papel.id ? { ...food, householdUnit: 'pack' } : food)) }
    mocks.setHouseholdQuantity.mockResolvedValue({ data: null, error: null })
    mocks.fetchFoods.mockResolvedValue(ok(data.foods))
    const { user } = setup()

    const change = await screen.findByRole('button', { name: 'Cambiar la cantidad de Papel higiénico' })
    expect(change).toHaveTextContent('2 packs')
    await user.click(change)
    await user.clear(screen.getByLabelText(/Cuánto comprar/))
    await user.type(screen.getByLabelText(/Cuánto comprar/), '3')
    await user.click(screen.getByRole('button', { name: 'Guardar cantidad' }))

    expect(mocks.setHouseholdQuantity).toHaveBeenCalledWith('h1', papel.id, 3)
  })

  it('el editor de cantidad de casa se oculta solo a los 30 s y el foco vuelve a su cantidad', async () => {
    withPaper()
    presence = new Map([[papel.id, { foodId: papel.id, inStock: false, listWeek: null, wantQty: 2 }]])
    setup()

    const change = await screen.findByRole('button', { name: 'Cambiar la cantidad de Papel higiénico' })
    vi.useFakeTimers({ shouldAdvanceTime: false, toFake: ['setTimeout', 'clearTimeout'] })
    try {
      fireEvent.click(change)
      expect(screen.getByRole('group', { name: 'Cantidad de Papel higiénico' })).toHaveFocus()
      act(() => void vi.advanceTimersByTime(30100))
      expect(screen.queryByRole('group', { name: 'Cantidad de Papel higiénico' })).not.toBeInTheDocument()
      expect(change).toHaveAttribute('aria-expanded', 'false')
      // Su botón sí se ve en la fila: ahí vuelve el foco, como hasta ahora.
      expect(change).toHaveFocus()
    } finally {
      vi.useRealTimers()
    }
  })

  it('con la dieta cubierta, avisa y sigue enseñando lo de casa', async () => {
    withPaper()
    stock = data.foods.filter((food) => !food.household).map((food, index) => item({ id: `y${index}`, foodId: food.id, quantity: 100000 }))
    setup()

    expect(await screen.findByText('Lo de la dieta ya lo tienes')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Papel higiénico/ })).toBeInTheDocument()
  })

  it('marcarlo comprado apunta que hay, con la semana de la lista', async () => {
    withPaper()
    const { user } = setup()

    await user.click(await screen.findByRole('checkbox', { name: /Papel higiénico/ }))

    expect(mocks.setFoodPresence).toHaveBeenCalledWith('h1', papel.id, true, MONDAY)
    expect(mocks.addStock).not.toHaveBeenCalled()
  })

  it('al marcarlo se queda sin acciones, pero la casilla es la misma y conserva el foco', async () => {
    withPaper()
    mocks.setFoodPresence.mockImplementation(async () => {
      presence = new Map([[papel.id, { foodId: papel.id, inStock: true, listWeek: MONDAY }]])
      return ok(null)
    })
    const { user } = setup()
    const checkbox = await screen.findByRole('checkbox', { name: /Papel higiénico/ })

    await user.click(checkbox)

    await waitFor(() => expect(screen.queryByRole('button', { name: /Quitar Papel/ })).not.toBeInTheDocument())
    expect(screen.getByRole('checkbox', { name: /Papel higiénico/ })).toBe(checkbox)
    expect(checkbox).toHaveFocus()
  })

  it('se puede quitar de la lista mientras no se compra', async () => {
    withPaper()
    mocks.deleteFood.mockResolvedValue(ok(null))
    mocks.fetchFoods.mockResolvedValue(ok(data.foods.filter((food) => food.id !== papel.id)))
    const { user } = setup()

    await screen.findByRole('checkbox', { name: /Papel higiénico/ })
    // Sin cantidad que ajustar, deslizando solo sale «Quitar».
    expect(screen.queryByRole('button', { name: 'Ajustar Papel higiénico' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar Papel higiénico de la lista' }))

    expect(screen.queryByRole('checkbox', { name: /Papel higiénico/ })).not.toBeInTheDocument()
    expect(screen.getByText('Quitado Papel higiénico de la lista')).toBeInTheDocument()
    // Aún no se ha borrado: mientras dure el aviso se puede deshacer.
    expect(mocks.deleteFood).not.toHaveBeenCalled()
  })

  // Con el aviso a la vista y el reloj falso, para controlar sus 6 segundos.
  async function removePaper() {
    withPaper()
    mocks.deleteFood.mockResolvedValue(ok(null))
    const result = setup()
    await screen.findByRole('checkbox', { name: /Papel higiénico/ })
    const now = new Date()
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(now)
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Papel higiénico de la lista' }))
    return result
  }
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

  it('«Deshacer» devuelve el producto a la lista sin haber borrado nada', async () => {
    await removePaper()

    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))

    expect(screen.getByRole('checkbox', { name: /Papel higiénico/ })).not.toBeChecked()
    expect(screen.queryByText('Quitado Papel higiénico de la lista')).not.toBeInTheDocument()
    await wait(10000)
    expect(mocks.deleteFood).not.toHaveBeenCalled()
  })

  it('a los 6 segundos se cierra el aviso y se borra de verdad', async () => {
    await removePaper()

    await wait(5900)
    expect(mocks.deleteFood).not.toHaveBeenCalled()
    await wait(200)

    expect(mocks.deleteFood).toHaveBeenCalledWith(papel.id)
    expect(screen.queryByText('Quitado Papel higiénico de la lista')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Papel higiénico/ })).not.toBeInTheDocument()
  })

  it('mientras «Deshacer» tiene el foco, no se borra', async () => {
    await removePaper()

    act(() => screen.getByRole('button', { name: 'Deshacer' }).focus())
    await wait(20000)

    expect(mocks.deleteFood).not.toHaveBeenCalled()
  })

  it('salir de la pantalla antes de tiempo también lo borra', async () => {
    const { unmount } = await removePaper()

    unmount()

    expect(mocks.deleteFood).toHaveBeenCalledWith(papel.id)
  })

  it('si el borrado falla, el producto vuelve con el error', async () => {
    await removePaper()
    mocks.deleteFood.mockResolvedValue(failed('No se ha podido borrar.'))

    await wait(6100)

    expect(screen.getByRole('checkbox', { name: /Papel higiénico/ })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido borrar.')
  })

  it('una vez comprado ya no se puede quitar', async () => {
    withPaper()
    presence = new Map([[papel.id, { foodId: papel.id, inStock: true, listWeek: MONDAY }]])
    setup()

    await screen.findByRole('button', { name: /^Comprado \(1\)$/ })
    expect(screen.queryByRole('button', { name: /Quitar Papel/ })).not.toBeInTheDocument()
  })

  it('sin dieta sigue enseñando lo apuntado de la casa', async () => {
    withPaper()
    data = { ...data, diets: [], dietsById: new Map() }
    setup()

    expect(await screen.findByRole('checkbox', { name: /Papel higiénico/ })).toBeInTheDocument()
    expect(screen.queryByText('No hay dieta para esta semana')).not.toBeInTheDocument()
  })
})

describe('ShoppingPage cambiar el alimento en la dieta', () => {
  async function openSwap(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByRole('heading', { name: 'Carnicería' })
    await openDetails(user, 'Pechuga de pollo')
    await user.click(screen.getByRole('button', { name: 'Cambiar este alimento en la dieta' }))
  }
  const chooseFood = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(screen.getByRole('button', { name: /Cambiar por/ }))
    await user.click(await screen.findByRole('button', { name: name }))
  }

  it('se cambia por otro alimento tras ver los macros de los dos, y la lista se recarga', async () => {
    mocks.replaceDietFood.mockResolvedValue(ok(4))
    const { user } = setup()
    await openSwap(user)
    expect(screen.getByRole('button', { name: 'Cambiar en la dieta' })).toBeDisabled()

    await chooseFood(user, 'Lentejas')

    expect(screen.getByText('Ahora: Pechuga de pollo')).toBeInTheDocument()
    expect(screen.getByText('Después: Lentejas')).toBeInTheDocument()
    expect(screen.getByText(/340 kcal · proteína 24 g/)).toBeInTheDocument()
    const loads = mocks.loadShoppingStatic.mock.calls.length
    await user.click(screen.getByRole('button', { name: 'Cambiar en la dieta' }))

    expect(mocks.replaceDietFood).toHaveBeenCalledWith('h1', FOODS.pollo.id, FOODS.lentejas.id)
    expect(await screen.findByText('Pechuga de pollo cambiado por Lentejas en la dieta.')).toBeInTheDocument()
    await waitFor(() => expect(mocks.loadShoppingStatic.mock.calls.length).toBeGreaterThan(loads))
  })

  it('un fallo se dice en el panel y no recarga nada', async () => {
    mocks.replaceDietFood.mockResolvedValue(failed('Algún plato ya lleva ese alimento. Cámbialo a mano en ese plato y vuelve a intentarlo.'))
    const { user } = setup()
    await openSwap(user)
    await chooseFood(user, 'Lentejas')
    const loads = mocks.loadShoppingStatic.mock.calls.length

    await user.click(screen.getByRole('button', { name: 'Cambiar en la dieta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Algún plato ya lleva ese alimento')
    expect(mocks.loadShoppingStatic.mock.calls.length).toBe(loads)
    expect(screen.getByRole('button', { name: 'Cambiar en la dieta' })).toBeEnabled()
  })

  it('cancelar cierra el panel sin cambiar nada', async () => {
    const { user } = setup()
    await openSwap(user)

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByRole('button', { name: 'Cambiar este alimento en la dieta' })).toBeInTheDocument()
    expect(mocks.replaceDietFood).not.toHaveBeenCalled()
  })

  it('no se ofrece cambiar los productos de la casa ni se puede elegirlos', async () => {
    const papel = makeFood('f-papel', 'Papel higiénico', 0, 0, 0, 0, { store: 'mercadona', stockMode: 'presence', household: true })
    data = { ...data, foods: [...data.foods, papel] }
    presence = new Map([[papel.id, { foodId: papel.id, inStock: false, listWeek: null }]])
    const { user } = setup()
    await openSwap(user)

    await user.click(screen.getByRole('button', { name: /Cambiar por/ }))

    expect(await screen.findByRole('button', { name: 'Lentejas' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Papel higiénico' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajustar Papel higiénico' })).not.toBeInTheDocument()
  })
})

describe('ShoppingPage pasillos de Mercadona y comercio', () => {
  const productFor = (id: string, categoryId: number): MercadonaProduct => ({
    id, name: id, packaging: null, thumbnailUrl: null, sizeFormat: null, unitSize: null, totalUnits: null, unitName: null,
    packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId,
  })
  const linkTo = (foodId: string, categoryId: number) => (food: (typeof data.foods)[number]) =>
    food.id === foodId ? { ...food, mercadonaProduct: productFor(`p-${foodId}`, categoryId) } : food
  const AISLES = new Map([
    [1, { name: 'Legumbres', rootId: 10, rootName: 'Arroz, legumbres y pasta', position: 4 }],
    [2, { name: 'Huevos', rootId: 20, rootName: 'Huevos, leche y mantequilla', position: 1 }],
  ])

  it('dibuja las secciones de Mercadona en el orden de la tienda y «Otros» al final', async () => {
    data = { ...data, foods: data.foods.map(linkTo(FOODS.lentejas.id, 1)).map(linkTo(FOODS.yogur.id, 2)) }
    mocks.fetchMercadonaAisles.mockResolvedValue(ok(AISLES))
    setup()
    const mercadona = (await screen.findByRole('heading', { name: 'Mercadona' })).closest('section') as HTMLElement
    await waitFor(() => expect(within(mercadona).getByRole('heading', { name: 'Arroz, legumbres y pasta' })).toBeInTheDocument())
    const headings = within(mercadona).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    expect(headings[0]).toBe('Huevos, leche y mantequilla')
    expect(headings.at(-1)).toBe('Otros')
    const legumbres = within(mercadona).getByRole('region', { name: 'Arroz, legumbres y pasta' })
    expect(within(legumbres).getByRole('checkbox', { name: /Lentejas/ })).toBeInTheDocument()
  })

  it('sin pasillos (fallo al pedirlos) Mercadona va sin secciones', async () => {
    setup()
    const mercadona = (await screen.findByRole('heading', { name: 'Mercadona' })).closest('section') as HTMLElement
    expect(within(mercadona).queryAllByRole('heading', { level: 3 })).toEqual([])
  })

  it('cambiar el comercio desde la fila la pasa a la otra tienda y lo avisa', async () => {
    mocks.setFoodStore.mockResolvedValue(ok('butcher'))
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Mercadona' })
    await openDetails(user, 'Lentejas')
    const store = screen.getByRole('group', { name: 'Dónde se compra' })
    expect(within(store).getByRole('button', { name: 'Mercadona' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(store).getByRole('button', { name: 'Carnicería' }))
    expect(mocks.setFoodStore).toHaveBeenCalledWith('h1', FOODS.lentejas.id, 'butcher')
    expect(await screen.findByText('Lentejas pasa a Carnicería.')).toBeInTheDocument()
    const butcher = screen.getByRole('heading', { name: 'Carnicería' }).closest('section') as HTMLElement
    expect(within(butcher).getByRole('checkbox', { name: /Lentejas/ })).toBeInTheDocument()
  })

  it('si falla, la fila sigue en su tienda con el comercio de antes y el error', async () => {
    const answer = deferred<{ data: null; error: { message: string } }>()
    mocks.setFoodStore.mockReturnValue(answer.promise)
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Mercadona' })
    await openDetails(user, 'Lentejas')
    const store = screen.getByRole('group', { name: 'Dónde se compra' })
    await user.click(within(store).getByRole('button', { name: 'Frutería' }))
    expect(within(store).getByRole('button', { name: 'Frutería' })).toHaveAttribute('aria-pressed', 'true')
    await act(async () => answer.resolve({ data: null, error: { message: 'Ya no existe. Vuelve a la lista y recarga.' } }))
    expect(within(store).getByRole('button', { name: 'Mercadona' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Ya no existe. Vuelve a la lista y recarga.')
    const mercadona = screen.getByRole('heading', { name: 'Mercadona' }).closest('section') as HTMLElement
    expect(within(mercadona).getByRole('checkbox', { name: /Lentejas/ })).toBeInTheDocument()
  })
})

describe('ShoppingPage estado que se conserva', () => {
  const storeOpen = (name: string) =>
    screen.getByRole('button', { name: new RegExp(`^${name}`) }).getAttribute('aria-expanded') === 'true'

  it('de entrada, Mercadona abierta y las demás tiendas plegadas', async () => {
    sessionStorage.clear()
    setup()
    await screen.findByRole('heading', { name: 'Mercadona' })
    expect(storeOpen('Mercadona')).toBe(true)
    expect(storeOpen('Carnicería')).toBe(false)
    expect(storeOpen('Frutería')).toBe(false)
  })

  it('lo plegado de las tiendas sigue igual al salir y volver', async () => {
    const first = setup()
    await screen.findByRole('heading', { name: 'Mercadona' })
    await first.user.click(screen.getByRole('button', { name: /^Mercadona/ }))
    expect(storeOpen('Mercadona')).toBe(false)
    act(() => first.router.dispose())
    document.body.innerHTML = ''

    setup()
    await screen.findByRole('heading', { name: 'Mercadona' })
    expect(storeOpen('Mercadona')).toBe(false)
    expect(storeOpen('Carnicería')).toBe(true)
  })
})

describe('ShoppingPage comida añadida a mano', () => {
  const extra = (grams: number | null, listWeek = MONDAY): ShoppingExtra => ({ id: 'x1', foodId: FOODS.zanahoria.id, listWeek, grams })

  it('una fila añadida a mano lo dice y «Quitar lo añadido», en el panel de ajustar, lo borra y recarga', async () => {
    extras = [extra(1000)]
    mocks.removeShoppingExtras.mockResolvedValue(ok(null))
    const { user } = setup()

    await screen.findByRole('checkbox', { name: /Zanahoria/ })
    const row = liOf('Zanahoria')
    await user.click(within(row).getByRole('button', { name: 'Por qué esa cantidad de Zanahoria' }))
    expect(within(row).getByText('Añadido a mano')).toBeInTheDocument()
    mocks.loadShoppingStock.mockImplementation(async () => ok({ extras: [], skips: [], stock, purchases, presence }))
    // «Quitar lo añadido» está dentro de «Ajustar», no a la vista.
    expect(within(row).queryByRole('button', { name: 'Quitar lo añadido de Zanahoria' })).not.toBeInTheDocument()
    await user.click(within(row).getByRole('button', { name: 'Ajustar Zanahoria' }))
    await user.click(within(row).getByRole('button', { name: 'Quitar lo añadido de Zanahoria' }))

    expect(mocks.removeShoppingExtras).toHaveBeenCalledWith('h1', FOODS.zanahoria.id, expect.any(String))
    await waitFor(() => expect(screen.queryByText('Añadido a mano')).not.toBeInTheDocument())
  })

  it('un extra de una semana anterior sigue en la lista (se arrastra hasta comprarlo)', async () => {
    extras = [extra(null, '2026-10-26')]
    setup()

    expect(await screen.findByRole('checkbox', { name: /Zanahoria/ })).toBeInTheDocument()
  })

  it('el «+» abre la hoja del buscador, con Mercadona y «Crear a mano» al escribir', async () => {
    mocks.searchMercadonaProducts.mockResolvedValue(ok([]))
    const { user } = setup()

    await user.click(await screen.findByRole('button', { name: 'Añadir a la lista' }))
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).queryByRole('button', { name: /a mano/ })).not.toBeInTheDocument()
    await user.type(within(sheet).getByRole('searchbox', { name: 'Buscar' }), 'agua')
    expect(within(sheet).getByRole('button', { name: /^Crear «agua» a mano/ })).toBeInTheDocument()
  })

  it('si ya tienes algo con ese nombre no ofrece «Crear a mano» y sale el primero (issue 311)', async () => {
    mocks.searchMercadonaProducts.mockResolvedValue(ok([]))
    const { user } = setup()

    await user.click(await screen.findByRole('button', { name: 'Añadir a la lista' }))
    const sheet = screen.getByRole('dialog')
    const box = within(sheet).getByRole('searchbox', { name: 'Buscar' })
    // En plural y con la cantidad delante sigue siendo el mismo alimento.
    await user.type(box, '2 packs de zanahorias')
    expect(within(sheet).getByRole('button', { name: 'Elegir Zanahoria' })).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: /a mano/ })).not.toBeInTheDocument()

    // Con un nombre solo parecido el botón sigue.
    await user.clear(box)
    await user.type(box, 'zana')
    expect(within(sheet).getByRole('button', { name: /^Crear «zana» a mano/ })).toBeInTheDocument()
  })

  it('marcar un extra «a gusto» pide la cantidad en vez de inventar 10 g en stock (issue 305)', async () => {
    extras = [{ ...extra(null), foodId: FOODS.gambas.id }]
    const { user } = setup()
    await user.click(await screen.findByRole('checkbox', { name: /Gambas/ }))

    // No compra nada todavía: abre el editor vacío y la fila sigue sin marcar.
    const quantity = await screen.findByLabelText('Cantidad')
    expect(quantity).toHaveValue('')
    expect(mocks.addStock).not.toHaveBeenCalled()
    expect(rowOf('Gambas')).not.toBeChecked()

    // Cerrar y volver a marcar no resucita lo escrito antes: abre vacío otra vez.
    await user.type(quantity, '999')
    await user.click(screen.getByRole('button', { name: 'Cambiar la cantidad de Gambas' }))
    await user.click(rowOf('Gambas'))
    expect(await screen.findByLabelText('Cantidad')).toHaveValue('')

    await user.type(screen.getByLabelText('Cantidad'), '250')
    await user.click(screen.getByRole('button', { name: 'Comprado' }))
    expect(mocks.addStock).toHaveBeenCalledWith('h1', {
      kind: 'purchase',
      foodId: FOODS.gambas.id,
      quantity: 250,
      location: FOODS.gambas.location,
      listWeek: MONDAY,
    })
  })

  it('comprar una fila que solo es lo añadido a mano tampoco saca aviso con «Deshacer»', async () => {
    extras = [{ ...extra(1000), foodId: FOODS.gambas.id }]
    const { user } = setup()
    await user.click(await screen.findByRole('checkbox', { name: /Gambas/ }))

    expect(await screen.findByText('Gambas, comprado.', undefined, SETTLED)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })
})

describe('ShoppingPage crear un alimento sin salir de la lista', () => {
  const tofu = makeFood('f-tofu', 'Tofu', 76, 8, 2, 4, { units: [] })
  type User = ReturnType<typeof userEvent.setup>

  // Desde un desplegable de la fila («Cambiar por»).
  async function openCreateFromSelect(user: User, trigger: RegExp, query: string) {
    await user.click(screen.getByRole('button', { name: trigger }))
    const sheet = screen.getByRole('dialog')
    await user.type(within(sheet).getByRole('textbox'), query)
    await user.click(within(sheet).getByRole('button', { name: `Crear «${query}» a mano` }))
  }
  async function openCreate(user: User, query: string) {
    const sheet = screen.getByRole('dialog')
    await user.type(within(sheet).getByRole('searchbox', { name: 'Buscar' }), query)
    await user.click(within(sheet).getByRole('button', { name: new RegExp(`^Crear «${query}» a mano`) }))
    await user.click(within(sheet).getByRole('button', { name: /^Un alimento/ }))
  }
  async function save(user: User) {
    await openManualFood()
    await user.type(screen.getByLabelText(/^kcal/i), '76')
    await user.type(screen.getByLabelText(/^proteína/i), '8')
    await user.type(screen.getByLabelText(/^hidratos/i), '2')
    await user.type(screen.getByLabelText(/^grasa/i), '4')
    await user.click(screen.getByRole('button', { name: 'Guardar y usar' }))
  }
  async function openAddToList(user: User) {
    await user.click(await screen.findByRole('button', { name: 'Añadir a la lista' }))
  }

  beforeEach(() => {
    mocks.addShoppingExtra.mockReset().mockResolvedValue({ data: null, error: null })
    mocks.searchMercadonaProducts.mockResolvedValue(ok([]))
    mocks.createFood.mockResolvedValue({ food: tofu, savedId: tofu.id, error: null })
  })

  async function fillAndSave(user: User, quantity?: string) {
    await openManualFood()
    await user.type(screen.getByLabelText(/^kcal/i), '76')
    await user.type(screen.getByLabelText(/^proteína/i), '8')
    await user.type(screen.getByLabelText(/^hidratos/i), '2')
    await user.type(screen.getByLabelText(/^grasa/i), '4')
    if (quantity !== undefined) {
      await user.click(screen.getByRole('button', { name: /A ojo/ }))
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Gramos/ }))
      await user.clear(screen.getByRole('textbox', { name: /^Cantidad para la compra/ }))
      await user.type(screen.getByRole('textbox', { name: /^Cantidad para la compra/ }), quantity)
    }
    await user.click(screen.getByRole('button', { name: 'Guardar y añadir' }))
  }

  it('desde «Añadir a la lista» pide la cantidad en la ficha y lo apunta al guardar', async () => {
    const { user } = setup()
    await openAddToList(user)
    await openCreate(user, 'Tofu')
    expect(screen.getByRole('heading', { name: 'Nuevo alimento' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Compra' })).not.toBeInTheDocument()
    // Con las tarjetas arriba para poder cambiar a «Otra cosa de casa».
    expect(screen.getByRole('button', { name: /^Un alimento/ })).toHaveAttribute('aria-pressed', 'true')

    await fillAndSave(user, '400')

    expect(await screen.findByText('«Tofu · 400 g» está en la lista.')).toBeInTheDocument()
    expect(mocks.addShoppingExtra).toHaveBeenCalledWith('h1', 'f-tofu', MONDAY, 400)
    expect(screen.queryByRole('heading', { name: 'Nuevo alimento' })).not.toBeInTheDocument()
  })

  it('sin unidades propias se apunta «a ojo» sin escribir nada', async () => {
    const { user } = setup()
    await openAddToList(user)
    await openCreate(user, 'Tofu')

    await fillAndSave(user)

    expect(await screen.findByText('«Tofu · a ojo» está en la lista.')).toBeInTheDocument()
    expect(mocks.addShoppingExtra).toHaveBeenCalledWith('h1', 'f-tofu', MONDAY, null)
  })

  it('si apuntarlo falla, deja el alimento elegido sin volver a crearlo', async () => {
    mocks.addShoppingExtra.mockResolvedValue({ data: null, error: { message: 'No se pudo añadir.' } })
    const { user } = setup()
    await openAddToList(user)
    await openCreate(user, 'Tofu')

    await fillAndSave(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo añadir.')
    expect(screen.getByRole('button', { name: /^Alimento Tofu/ })).toBeInTheDocument()
    expect(mocks.createFood).toHaveBeenCalledTimes(1)
  })

  it('cancelar la pantalla de macros devuelve a la hoja con lo escrito', async () => {
    const { user } = setup()
    await openAddToList(user)
    await openCreate(user, 'Tofu')

    await user.click(screen.getByRole('button', { name: 'Volver a la compra' }))

    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Tofu')
    expect(mocks.createFood).not.toHaveBeenCalled()
  })

  it('desde la pantalla de macros se puede cambiar a «Otra cosa de casa»', async () => {
    const { user } = setup()
    await openAddToList(user)
    await openCreate(user, 'Tofu')

    await user.click(screen.getByRole('button', { name: /^Otra cosa de casa/ }))

    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Tofu')
    expect(screen.getByRole('button', { name: /^Otra cosa de casa/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Añadir a la lista' })).toBeEnabled()
  })

  it('desde «Cambiar este alimento en la dieta» vuelve con él elegido y sigue pidiendo confirmar', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Carnicería' })
    await openDetails(user, 'Pechuga de pollo')
    await user.click(screen.getByRole('button', { name: 'Cambiar este alimento en la dieta' }))
    await openCreateFromSelect(user, /Cambiar por/, 'Tofu')

    await save(user)

    expect(await screen.findByText('Después: Tofu')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cambiar en la dieta' })).toBeEnabled()
    expect(mocks.replaceDietFood).not.toHaveBeenCalled()
  })
})

describe('ShoppingPage «Esta vez no» (fase 42)', () => {
  const skipPollo: ShoppingSkip = { foodId: FOODS.pollo.id, listWeek: MONDAY }

  it('«Esta vez no» del editor guarda el salto de la semana de compra, avisa y la fila pasa a «No lo compras»', async () => {
    const { user } = setup()
    await screen.findByRole('checkbox', { name: /Pechuga de pollo/ })
    mocks.loadShoppingStock.mockImplementation(async () => ok({ extras, skips: [skipPollo], stock, purchases, presence }))

    await openAdjust(user, 'Pechuga de pollo')
    await user.click(screen.getByRole('button', { name: 'Esta vez no compro Pechuga de pollo' }))

    expect(mocks.addShoppingSkip).toHaveBeenCalledWith('h1', FOODS.pollo.id, MONDAY)
    expect(await screen.findByText('Pechuga de pollo, esta vez no.')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Pechuga de pollo/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No lo compras (1)' })).toBeInTheDocument()
    expect(mocks.addStock).not.toHaveBeenCalled()
  })


  it('«Deshacer» en la sección borra el salto y la fila vuelve', async () => {
    skips = [skipPollo]
    const { user } = setup()
    const toggle = await screen.findByRole('button', { name: 'No lo compras (1)' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    mocks.loadShoppingStock.mockImplementation(async () => ok({ extras, skips: [], stock, purchases, presence }))

    await user.click(screen.getByRole('button', { name: 'Deshacer: comprar Pechuga de pollo' }))

    expect(mocks.removeShoppingSkip).toHaveBeenCalledWith('h1', FOODS.pollo.id, MONDAY)
    expect(await screen.findByRole('checkbox', { name: /Pechuga de pollo/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^No lo compras/ })).not.toBeInTheDocument()
  })

  it('el aviso «esta vez no» tiene «Deshacer»', async () => {
    const { user } = setup()
    await screen.findByRole('checkbox', { name: /Pechuga de pollo/ })
    await openAdjust(user, 'Pechuga de pollo')
    await user.click(screen.getByRole('button', { name: 'Esta vez no compro Pechuga de pollo' }))
    await screen.findByText('Pechuga de pollo, esta vez no.')

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))

    expect(mocks.removeShoppingSkip).toHaveBeenCalledWith('h1', FOODS.pollo.id, MONDAY)
  })

  it('si guardar el salto falla, la fila sigue en la lista con el error', async () => {
    mocks.addShoppingSkip.mockResolvedValue(failed('No se ha podido guardar.'))
    const { user } = setup()
    await screen.findByRole('checkbox', { name: /Pechuga de pollo/ })
    await openAdjust(user, 'Pechuga de pollo')

    await user.click(screen.getByRole('button', { name: 'Esta vez no compro Pechuga de pollo' }))

    expect(await screen.findByText('No se ha podido guardar.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Pechuga de pollo/ })).toBeInTheDocument()
  })

  it('una fila «hay / no hay» se salta desde su acción, sin editor', async () => {
    data = {
      ...data,
      foods: data.foods.map((food) => (food.id === FOODS.zanahoria.id ? { ...food, stockMode: 'presence' as const } : food)),
    }
    const { user } = setup()
    await screen.findByRole('checkbox', { name: /Zanahoria/ })

    await user.click(screen.getByRole('button', { name: 'Esta vez no compro Zanahoria' }))

    expect(mocks.addShoppingSkip).toHaveBeenCalledWith('h1', FOODS.zanahoria.id, MONDAY)
  })

  it('un producto de la casa no tiene «Esta vez no» (ya tiene su X)', async () => {
    const papel = makeFood('f-papel', 'Papel higiénico', 0, 0, 0, 0, { store: 'mercadona', stockMode: 'presence', household: true })
    data = { ...data, foods: [...data.foods, papel] }
    setup()
    await screen.findByRole('checkbox', { name: /Papel higiénico/ })

    expect(screen.queryByRole('button', { name: 'Esta vez no compro Papel higiénico' })).not.toBeInTheDocument()
  })
})

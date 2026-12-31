import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { listRange } from '@/lib/shoppingRange'
import type { ShoppingStatic } from '@/lib/shoppingWeek'
import type { WeekPurchase } from '@/lib/stock'
import { dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { StoreShoppingPage } from './StoreShoppingPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  loadShoppingStatic: vi.fn(),
  loadShoppingStock: vi.fn(),
  moveStock: vi.fn(),
  clearStockThawed: vi.fn(),
  repackPurchase: vi.fn(),
  fetchMealNeeds: vi.fn(),
  proposePacks: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/shoppingWeek', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/shoppingWeek')>()),
  loadShoppingStatic: mocks.loadShoppingStatic,
  loadShoppingStock: mocks.loadShoppingStock,
}))
vi.mock('@/lib/stock', () => ({ moveStock: mocks.moveStock, clearStockThawed: mocks.clearStockThawed, repackPurchase: mocks.repackPurchase }))
vi.mock('@/lib/mealNeedsSync', () => ({ fetchMealNeeds: mocks.fetchMealNeeds, withOptionNames: (_householdId: string, needs: unknown) => needs }))
vi.mock('@/lib/packProposal', () => ({ proposePacks: mocks.proposePacks }))

const MONDAY = '2026-11-02'
const ok = <T,>(data: T) => ({ data, error: null })
const purchase = (extra: Partial<WeekPurchase> = {}): WeekPurchase => ({
  itemId: 'p1',
  foodId: FOODS.pollo.id,
  listWeek: MONDAY,
  location: 'fridge',
  createdAt: new Date(2026, 10, 2, 9).toISOString(),
  grams: 600,
  openedOn: null,
  touched: false, moved: false,
  ...extra,
})

let purchases: WeekPurchase[]

// Por defecto el pollo se usa más adelante y se congela: queda por colocar.
function setup() {
  const router = createMemoryRouter(
    [
      { path: '/compra', element: <p>Lista</p> },
      { path: '/compra/guardar', element: <StoreShoppingPage /> },
    ],
    { initialEntries: [`/compra/guardar?semana=${MONDAY}&alcance=semana`] },
  )
  render(<RouterProvider router={router} />)
  return { user: userEvent.setup(), router }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 2, 12))
  Object.values(mocks).forEach((mock) => mock.mockReset())
  purchases = [purchase()]
  const data = dayData()
  mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
  mocks.loadShoppingStatic.mockImplementation(async (_hid: string, monday: string, today: string, scope: 'week' | 'diet') => {
    const range = listRange(data.diets, monday, today, scope)
    const loaded: ShoppingStatic = { monday, scope, range, data, views: range.dates.map((date) => ({ date, view: buildDayView(data, date) })) }
    return ok(loaded)
  })
  mocks.loadShoppingStock.mockImplementation(async () => ok({ stock: [], purchases, presence: new Map(), extras: [] }))
  mocks.moveStock.mockResolvedValue(ok(null))
  mocks.clearStockThawed.mockResolvedValue(ok(null))
  mocks.repackPurchase.mockResolvedValue(ok(null))
  mocks.fetchMealNeeds.mockResolvedValue(ok([]))
  mocks.proposePacks.mockReturnValue({ packs: [], leftover: 0 })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('StoreShoppingPage', () => {
  it('dos compras iguales son una línea, dice lo que había y mueve las dos (issue 307)', async () => {
    purchases = [purchase(), purchase({ itemId: 'p2', grams: 400 })]
    const had = { id: 'old', foodId: FOODS.pollo.id, dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '', quantity: 720 }
    mocks.loadShoppingStock.mockImplementation(async () => ok({ stock: [had], purchases, presence: new Map(), extras: [] }))
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /1 cosa ya en su sitio/ }))
    expect(screen.getByText('Ya había 720 g en la nevera')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Congelador' }))
    await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))
    await waitFor(() => expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'p2', 'freezer'))
    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'p1', 'freezer')
  })

  it('mueve el envase a la ubicación elegida y vuelve a la lista', async () => {
    const { user, router } = setup()
    await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
    await user.click(screen.getByRole('button', { name: 'Congelador' }))
    await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))
    await waitFor(() => expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'p1', 'freezer'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/compra'))
  })

  it('no pone «Se usa…» bajo cada alimento', async () => {
    setup()
    await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
    expect(screen.queryByText(/^Se usa /)).toBeNull()
  })

  it('un fallo deja el error en la línea y no navega', async () => {
    mocks.moveStock.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    const { user, router } = setup()
    await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
    await user.click(screen.getByRole('button', { name: 'Congelador' }))
    await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(router.state.location.pathname).toBe('/compra/guardar')
  })

  it('al cambiar la ubicación de una línea con error, el error desaparece', async () => {
    mocks.moveStock.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    const { user } = setup()
    await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
    await user.click(screen.getByRole('button', { name: 'Congelador' }))
    await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nevera' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('sin compras de hoy avisa de que no hay nada que guardar', async () => {
    purchases = []
    setup()
    expect(await screen.findByText('No hay nada que guardar')).toBeInTheDocument()
  })

  // El pollo se guarda siempre en el congelador: comprado ahí no tiene nada de anormal.
  async function withUsualPollo() {
    const base = await mocks.loadShoppingStatic.getMockImplementation()!('h1', MONDAY, '2026-11-02', 'week')
    const foods = base.data.data.foods.map((food: { id: string }) => (food.id === FOODS.pollo.id ? { ...food, location: 'freezer' as const } : food))
    mocks.loadShoppingStatic.mockResolvedValue({ data: { ...base.data, data: { ...base.data.data, foods } }, error: null })
    purchases = [purchase({ location: 'freezer' })]
  }

  it('sin nada que colocar lo dice, con lo demás plegado y «Listo» que vuelve', async () => {
    await withUsualPollo()
    const { user, router } = setup()
    expect(await screen.findByText('Todo está en su sitio')).toBeInTheDocument()
    const fold = screen.getByRole('button', { name: /1 cosa ya en su sitio/ })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    await user.click(screen.getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/compra'))
    expect(mocks.moveStock).not.toHaveBeenCalled()
  })

  it('lo que ya está en su sitio se puede desplegar y cambiar a mano', async () => {
    await withUsualPollo()
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /1 cosa ya en su sitio/ }))
    await user.click(screen.getByRole('button', { name: 'Nevera' }))
    await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))
    await waitFor(() => expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'p1', 'fridge'))
  })

  it('lo que queda por colocar sale a la vista y no hay plegado si no hay nada más', async () => {
    setup()
    expect(await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })).toBeInTheDocument()
    expect(screen.queryByText('Todo está en su sitio')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ya en su sitio/ })).not.toBeInTheDocument()
  })

  describe('paquetes de la carnicería (fase 54)', () => {
    const PROPOSAL = {
      packs: [
        { mealDate: '2026-11-04', meal: 'lunch' as const, cut: 'en filetes', grams: 250, dishName: 'Lentejas con pollo' },
        { mealDate: '2026-11-05', meal: 'dinner' as const, cut: null, grams: 300, dishName: 'Fajitas de pollo' },
      ],
      leftover: 50,
    }
    const STORED = { itemId: 's1', foodId: 'x', dishId: null, location: 'freezer' as const, openedOn: null, listWeek: null, createdAt: '', quantity: 200, pack: { no: 1, mealDate: null, meal: null, cut: null } }

    async function withPollo(patch: { store?: 'butcher' | 'mercadona'; location?: 'freezer' | 'fridge' }, stock: unknown[] = []) {
      const base = await mocks.loadShoppingStatic.getMockImplementation()!('h1', MONDAY, '2026-11-02', 'week')
      const foods = base.data.data.foods.map((food: { id: string }) => (food.id === FOODS.pollo.id ? { ...food, ...patch } : food))
      mocks.loadShoppingStatic.mockResolvedValue({ data: { ...base.data, data: { ...base.data.data, foods } }, error: null })
      mocks.loadShoppingStock.mockImplementation(async () => ok({ stock, purchases, presence: new Map(), extras: [], skips: [] }))
      mocks.proposePacks.mockReturnValue(PROPOSAL)
    }
    const weight = (no: number) => screen.getByLabelText(`Peso del paquete ${no}, gramos`)

    it('un alimento de la carnicería al congelador enseña «Paquetes» con la propuesta y los números libres', async () => {
      await withPollo({ store: 'butcher' }, [STORED])
      const { user } = setup()
      await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
      expect(screen.queryByRole('button', { name: /Paquetes/ })).toBeNull()

      await user.click(screen.getByRole('button', { name: 'Congelador' }))

      const fold = screen.getByRole('button', { name: /Paquetes/ })
      expect(fold).toHaveTextContent('2 paquetes (nº 2–3) · confirma los pesos')
      expect(mocks.proposePacks).toHaveBeenLastCalledWith(expect.objectContaining({ foodId: FOODS.pollo.id, quantity: 600, purchaseDate: '2026-11-02' }))
      // Sobra poco: se despliega sola para preguntar.
      expect(fold).toHaveAttribute('aria-expanded', 'true')
      expect(weight(2)).toHaveValue('250')
      expect(screen.getByRole('group', { name: '¿Qué haces con ellos?' })).toHaveTextContent('Sobran 50 g.')
    })

    it('guarda los paquetes y quita el envase entero en una sola operación, sin moverlo', async () => {
      await withPollo({ store: 'butcher' })
      const { user, router } = setup()
      await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
      await user.click(screen.getByRole('button', { name: 'Congelador' }))
      await user.clear(weight(2))
      await user.type(weight(2), '288')
      expect(screen.getByText('era 300 g')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))

      await waitFor(() => expect(router.state.location.pathname).toBe('/compra'))
      expect(mocks.repackPurchase).toHaveBeenCalledWith('h1', 'p1', {
        kind: 'purchase',
        foodId: FOODS.pollo.id,
        quantity: 600,
        location: 'freezer',
        listWeek: MONDAY,
        packs: [
          { grams: 250, mealDate: '2026-11-04', meal: 'lunch', cut: 'en filetes' },
          { grams: 288, mealDate: '2026-11-05', meal: 'dinner', cut: null },
          // Sin contestar, lo que sobra se guarda en su paquete.
          { grams: 62, mealDate: null, meal: null, cut: 'Restos' },
        ],
      })
      expect(mocks.moveStock).not.toHaveBeenCalled()
    })

    it('si los paquetes pesan más de lo comprado avisa y no guarda nada', async () => {
      await withPollo({ store: 'butcher' })
      const { user } = setup()
      await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
      await user.click(screen.getByRole('button', { name: 'Congelador' }))
      await user.click(screen.getByRole('button', { name: /Paquetes/ }))
      await user.clear(weight(1))
      await user.type(weight(1), '400')

      expect(screen.getByText('Pesan 100 g más de lo comprado')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))

      expect(mocks.repackPurchase).not.toHaveBeenCalled()
      expect(screen.getByText('Revisa los pesos de los paquetes.')).toBeInTheDocument()

      // Al corregir el peso, el aviso se va (#310).
      await user.clear(weight(1))
      await user.type(weight(1), '200')
      expect(screen.queryByText('Revisa los pesos de los paquetes.')).not.toBeInTheDocument()
    })

    it('un paquete sin peso se despliega y no guarda', async () => {
      await withPollo({ store: 'butcher' })
      const { user } = setup()
      await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
      await user.click(screen.getByRole('button', { name: 'Congelador' }))
      await user.click(screen.getByRole('button', { name: /Paquetes/ }))
      await user.clear(weight(1))
      await user.click(screen.getByRole('button', { name: /Paquetes/ }))
      await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))

      expect(mocks.repackPurchase).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: /Paquetes/ })).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('Escribe el peso')).toBeInTheDocument()
    })

    it('si falla el reparto en paquetes, el error queda en la línea', async () => {
      await withPollo({ store: 'butcher' })
      mocks.repackPurchase.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
      const { user, router } = setup()
      await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
      await user.click(screen.getByRole('button', { name: 'Congelador' }))
      await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
      expect(router.state.location.pathname).toBe('/compra/guardar')
    })

    it('lo de Mercadona al congelador no lleva paquetes: se traslada y ya', async () => {
      await withPollo({ store: 'mercadona' })
      const { user } = setup()
      await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
      await user.click(screen.getByRole('button', { name: 'Congelador' }))

      expect(screen.queryByRole('button', { name: /Paquetes/ })).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))
      await waitFor(() => expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'p1', 'freezer'))
      expect(mocks.repackPurchase).not.toHaveBeenCalled()
    })

    it('la carnicería que se guarda siempre en el congelador sale a la vista con sus paquetes', async () => {
      await withPollo({ store: 'butcher', location: 'freezer' })
      purchases = [purchase({ location: 'freezer' })]
      const { user } = setup()

      expect(await screen.findByRole('button', { name: /Paquetes/ })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /ya en su sitio/ })).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))
      await waitFor(() => expect(mocks.repackPurchase).toHaveBeenCalledTimes(1))
    })

    it('si no hay comidas que proponer, se guarda como siempre', async () => {
      await withPollo({ store: 'butcher' })
      mocks.proposePacks.mockReturnValue({ packs: [], leftover: 600 })
      const { user } = setup()
      await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
      await user.click(screen.getByRole('button', { name: 'Congelador' }))

      expect(screen.queryByRole('button', { name: /Paquetes/ })).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))
      await waitFor(() => expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'p1', 'freezer'))
    })
  })
})

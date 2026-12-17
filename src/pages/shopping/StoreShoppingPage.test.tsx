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
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/shoppingWeek', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/shoppingWeek')>()),
  loadShoppingStatic: mocks.loadShoppingStatic,
  loadShoppingStock: mocks.loadShoppingStock,
}))
vi.mock('@/lib/stock', () => ({ moveStock: mocks.moveStock }))

const MONDAY = '2026-11-02'
const ok = <T,>(data: T) => ({ data, error: null })
const purchase = (extra: Partial<WeekPurchase> = {}): WeekPurchase => ({
  itemId: 'p1',
  foodId: FOODS.pollo.id,
  listWeek: MONDAY,
  location: 'fridge',
  createdAt: new Date(2026, 10, 2, 9).toISOString(),
  grams: 600,
  touched: false, moved: false,
  ...extra,
})

let purchases: WeekPurchase[]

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
})

afterEach(() => {
  vi.useRealTimers()
})

describe('StoreShoppingPage', () => {
  it('mueve el envase a la ubicación elegida y vuelve a la lista', async () => {
    const { user, router } = setup()
    await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })
    await user.click(screen.getByRole('button', { name: 'Congelador' }))
    await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))
    await waitFor(() => expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'p1', 'freezer'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/compra'))
  })

  it('dice el motivo de la propuesta con hoy o mañana en vez de la fecha', async () => {
    const base = await mocks.loadShoppingStatic.getMockImplementation()!('h1', MONDAY, '2026-11-02', 'week')
    const pollo = (id: string) => (food: { id: string }) => (food.id === id ? { ...food, location: 'fridge' as const } : food)
    const withFridge = { ...base.data, data: { ...base.data.data, foods: base.data.data.foods.map(pollo(FOODS.pollo.id)) } }
    mocks.loadShoppingStatic.mockResolvedValue({ data: withFridge, error: null })
    setup()
    expect(await screen.findByText(/^Se usa (hoy|mañana): a la nevera$/)).toBeInTheDocument()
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

  it('sin excepciones dice que todo se guarda como siempre, con lo habitual plegado y «Listo» que vuelve', async () => {
    await withUsualPollo()
    const { user, router } = setup()
    expect(await screen.findByText('Todo se guarda como siempre')).toBeInTheDocument()
    const fold = screen.getByRole('button', { name: /1 cosa en su sitio habitual/ })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    await user.click(screen.getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/compra'))
    expect(mocks.moveStock).not.toHaveBeenCalled()
  })

  it('lo habitual se puede desplegar y cambiar a mano', async () => {
    await withUsualPollo()
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /1 cosa en su sitio habitual/ }))
    await user.click(screen.getByRole('button', { name: 'Nevera' }))
    await user.click(screen.getByRole('button', { name: 'Guardar en su sitio' }))
    await waitFor(() => expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'p1', 'fridge'))
  })

  it('una excepción (congelable que se usa pronto) sale a la vista y no hay resumen de habituales', async () => {
    setup()
    expect(await screen.findByRole('group', { name: 'Dónde guardar Pechuga de pollo' })).toBeInTheDocument()
    expect(screen.queryByText('Todo se guarda como siempre')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /en su sitio habitual/ })).not.toBeInTheDocument()
  })
})

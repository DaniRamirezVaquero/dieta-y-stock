import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FOODS, makeFood } from '@/test/dayFixtures'
import { StockPage } from './StockPage'

const mocks = vi.hoisted(() => ({
  fetchFoodPresence: vi.fn(),
  setFoodPresence: vi.fn(),
  markHouseholdMissing: vi.fn(),
  useAuth: vi.fn(),
  fetchStock: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/stock', () => ({ fetchStock: mocks.fetchStock, setStockQuantity: vi.fn() }))
vi.mock('@/lib/foods', () => ({ fetchFoods: mocks.fetchFoods }))
vi.mock('@/lib/householdItems', () => ({ markHouseholdMissing: mocks.markHouseholdMissing }))
vi.mock('@/lib/foodPresence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foodPresence')>()),
  fetchFoodPresence: mocks.fetchFoodPresence,
  setFoodPresence: mocks.setFoodPresence,
}))
vi.mock('@/lib/dishes', () => ({ fetchDishes: mocks.fetchDishes }))

const house = (id: string, name: string, extra = {}) =>
  makeFood(id, name, 0, 0, 0, 0, { store: 'mercadona', stockMode: 'presence', household: true, ...extra })
const AGUA = house('f-agua', 'Agua mineral 1,5 L', { householdUnit: 'pack' })
const LEJIA = house('f-lejia', 'Lejía Estrella con detergente aroma limón')
const ok = <T,>(data: T) => ({ data, error: null })

function setup(url = '/stock?apartado=casa') {
  const router = createMemoryRouter([{ path: '/stock', element: <StockPage /> }, { path: '/compra', element: <p>Compra</p> }], { initialEntries: [url] })
  render(<RouterProvider router={router} />)
  return { router }
}

describe('Stock › Hogar', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    sessionStorage.clear()
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoodPresence.mockResolvedValue(
      ok(
        new Map([
          [AGUA.id, { foodId: AGUA.id, inStock: false, listWeek: null, wantQty: 2 }],
          [LEJIA.id, { foodId: LEJIA.id, inStock: true, listWeek: null }],
        ]),
      ),
    )
    mocks.setFoodPresence.mockResolvedValue({ data: null, error: null })
    mocks.markHouseholdMissing.mockResolvedValue({ data: null, error: null })
    mocks.fetchStock.mockResolvedValue(ok([]))
    mocks.fetchFoods.mockResolvedValue(ok([FOODS.pollo, AGUA, LEJIA]))
    mocks.fetchDishes.mockResolvedValue(ok([]))
  })

  it('el selector Alimentos / Hogar va bajo el buscador y Casa no pide sitio', async () => {
    setup()

    expect(await screen.findByText('Agua mineral 1,5 L')).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Buscar en Hogar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hogar' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'Nevera' })).not.toBeInTheDocument()
    expect(screen.queryByText('Pechuga de pollo')).not.toBeInTheDocument()
  })

  it('lo que no hay sale «En la lista» con su cantidad y lo que hay, con su tienda', async () => {
    setup()
    await screen.findByText('Agua mineral 1,5 L')

    expect(screen.getByText('En la lista · 2 packs')).toBeInTheDocument()
    expect(screen.getByText('Mercadona')).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: '¿Hay Agua mineral 1,5 L?' })).getByRole('button', { name: /^No hay/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(screen.getByRole('group', { name: /Lejía/ })).getByRole('button', { name: /^Hay/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('«No hay» lo apunta en la lista de la compra y «Hay» vuelve a marcarlo', async () => {
    const user = userEvent.setup()
    setup()
    await screen.findByText('Agua mineral 1,5 L')

    await user.click(screen.getByRole('button', { name: /^No hay: Lejía/ }))
    expect(mocks.markHouseholdMissing).toHaveBeenCalledWith('h1', LEJIA.id)
    expect(await screen.findByText(/Lejía.*apuntado en la lista de la compra/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Hay: Agua/ }))
    expect(mocks.setFoodPresence).toHaveBeenCalledWith('h1', AGUA.id, true)
  })

  it('el buscador filtra solo lo de Casa', async () => {
    const user = userEvent.setup()
    setup()
    await screen.findByText('Agua mineral 1,5 L')

    await user.type(screen.getByRole('searchbox', { name: 'Buscar en Hogar' }), 'lej')

    expect(screen.getByText('Lejía Estrella con detergente aroma limón')).toBeInTheDocument()
    expect(screen.queryByText('Agua mineral 1,5 L')).not.toBeInTheDocument()
  })

  it('sin productos de casa lo dice y lleva a la compra', async () => {
    mocks.fetchFoods.mockResolvedValue(ok([FOODS.pollo]))
    setup()

    expect(await screen.findByText(/Aún no hay productos de casa/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a la compra' })).toHaveAttribute('href', '/compra')
  })

  it('cambiar entre Alimentos y Hogar: en Alimentos no salen los productos de casa', async () => {
    const user = userEvent.setup()
    setup('/stock')
    await screen.findByRole('button', { name: 'Hogar' })
    expect(screen.queryByText('Agua mineral 1,5 L')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Hogar' }))
    expect(await screen.findByText('Agua mineral 1,5 L')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Alimentos' }))
    expect(screen.queryByText('Agua mineral 1,5 L')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nevera' })).toBeInTheDocument()
  })
})

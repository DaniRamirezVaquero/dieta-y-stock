import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dayData } from '@/test/dayData'
import { FOODS, makeDiet, option, slot, foodItem } from '@/test/dayFixtures'
import { addDays, mondayOf, todayISO } from '@/lib/dates'
import { buildDayView } from '@/lib/dayView'
import type { StockItem } from '@/lib/stock'
import type { DayData } from '@/lib/today'
import { StockFoodPage } from './StockFoodPage'

const mocks = vi.hoisted(() => ({ fetchStock: vi.fn(), loadShoppingStatic: vi.fn(), fetchFoods: vi.fn() }))

vi.mock('@/auth/useAuth', () => ({ useAuth: () => ({ status: 'signedIn', membership: { householdId: 'h1' } }) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/stock', () => ({ fetchStock: mocks.fetchStock }))
vi.mock('@/lib/foods', () => ({ fetchFoods: mocks.fetchFoods }))
vi.mock('@/lib/dishes', () => ({ fetchDishes: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/foodPresence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foodPresence')>()),
  fetchFoodPresence: async () => ({ data: new Map(), error: null }),
}))
vi.mock('@/lib/shoppingWeek', () => ({ loadShoppingStatic: mocks.loadShoppingStatic }))

const ok = <T,>(data: T) => ({ data, error: null })
const today = todayISO()
const item: StockItem = { id: 'a', foodId: FOODS.yogur.id, dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '2026-11-03T10:00:00Z', quantity: 250 }

// Yogur de merienda todos los días, desde hace una semana.
function statics() {
  const diet = makeDiet('d1', addDays(mondayOf(today), -7), [slot('snack', [option('Yogur', [foodItem(FOODS.yogur, 125)])])])
  const data: DayData = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })
  const view = (offset: number) => ({ date: addDays(today, offset), view: buildDayView(data, addDays(today, offset)) })
  const toSunday = Array.from({ length: 8 }, (_, index) => index).filter((index) => addDays(today, index) < addDays(mondayOf(today), 7))
  const rest = Array.from({ length: 8 }, (_, index) => index).filter((index) => !toSunday.includes(index))
  return { data, views: toSunday.map(view), after: rest.map(view), days: toSunday.length }
}

function setup() {
  const router = createMemoryRouter(
    [
      { path: '/stock/alimento/:foodId', element: <StockFoodPage /> },
      { path: '/plan', element: <p>Pantalla plan</p> },
    ],
    { initialEntries: [`/stock/alimento/${FOODS.yogur.id}`] },
  )
  render(<RouterProvider router={router} />)
  return router
}

describe('StockFoodPage: en qué comidas se gasta', () => {
  beforeEach(() => {
    mocks.fetchStock.mockResolvedValue(ok([item]))
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.loadShoppingStatic.mockReset()
    mocks.loadShoppingStatic.mockResolvedValue(ok(statics()))
  })

  it('plegada de entrada; al desplegar, cada comida lleva a su día en el plan y el atrás la deja abierta', async () => {
    const router = setup()
    const spent = statics().days * 250

    const toggle = await screen.findByRole('button', { name: new RegExp(`Se gastan ${spent >= 1000 ? '' : spent}`) })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: /Hoy · Merienda/ })).not.toBeInTheDocument()

    await userEvent.click(toggle)
    expect(router.state.location.search).toBe('?gastos=1')
    const link = screen.getByRole('link', { name: /Hoy · Merienda/ })
    expect(link).toHaveAttribute('href', `/plan?semana=${mondayOf(today)}&dia=${today}&comida=snack`)
    expect(link).toHaveTextContent('Daniel 125 g')

    await userEvent.click(link)
    await router.navigate(-1)
    expect(await screen.findByRole('button', { expanded: true, name: /Se gastan/ })).toBeInTheDocument()
  })

  it('con muchas comidas enseña cinco y «Ver N más»', async () => {
    const days = statics().days
    setup()
    await userEvent.click(await screen.findByRole('button', { name: /Se gastan/ }))
    const more = screen.queryByRole('button', { name: /Ver \d+ más/ })
    if (days > 5) {
      expect(more).toHaveTextContent(`Ver ${days - 5} más`)
      await userEvent.click(more!)
    }
    expect(screen.queryByRole('button', { name: /Ver \d+ más/ })).not.toBeInTheDocument()
  })

  it('sin comidas lo dice, sin desplegable', async () => {
    mocks.loadShoppingStatic.mockResolvedValue(ok({ ...statics(), views: [], after: [] }))
    setup()
    expect(await screen.findByText('No sale en ninguna comida')).toBeInTheDocument()
    expect(screen.queryByRole('button', { expanded: false, name: /comida/ })).not.toBeInTheDocument()
  })

  it('sin stock la fila va en «No queda nada en casa» con lo que falta', async () => {
    mocks.fetchStock.mockResolvedValue(ok([]))
    setup()
    expect(await screen.findByText('No queda nada en casa')).toBeInTheDocument()
    expect(await screen.findByText(/^Faltan/)).toBeInTheDocument()
  })

  it('si no carga el plan lo dice y deja reintentar, con el resto de la ficha', async () => {
    mocks.loadShoppingStatic.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido mirar el plan.')
    expect(screen.getByTestId('food-total')).toHaveTextContent('250 g')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('button', { name: /Se gastan/ })).toBeInTheDocument()
  })
})

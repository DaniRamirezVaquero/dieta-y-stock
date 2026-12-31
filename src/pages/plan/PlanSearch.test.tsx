import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dayData } from '@/test/dayData'
import { FOODS, foodItem, makeDiet, option, slot } from '@/test/dayFixtures'
import { addDays } from '@/lib/dates'
import { buildDayView } from '@/lib/dayView'
import type { DayData } from '@/lib/today'
import { PlanPage } from './PlanPage'

const mocks = vi.hoisted(() => ({ loadShoppingStatic: vi.fn(), fetchStock: vi.fn() }))

vi.mock('@/auth/useAuth', () => ({ useAuth: () => ({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } }) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/planWeek', () => ({ loadPlanWeek: () => new Promise(() => undefined) }))
vi.mock('@/lib/shoppingWeek', () => ({ loadShoppingStatic: mocks.loadShoppingStatic }))
vi.mock('@/lib/stock', () => ({ fetchStock: mocks.fetchStock }))

// Miércoles.
const TODAY = '2026-11-04'
const MONDAY = '2026-11-02'
const ok = <T,>(data: T) => ({ data, error: null })

function statics(monday: string) {
  const diet = makeDiet('d1', '2026-10-26', [
    slot('snack', [option('Yogur con pavo', [foodItem(FOODS.yogur, 125), foodItem(FOODS.pavo, 40)])]),
  ])
  const data: DayData = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })
  const view = (offset: number) => ({ date: addDays(monday, offset), view: buildDayView(data, addDays(monday, offset)) })
  const week = [0, 1, 2, 3, 4, 5, 6].filter((offset) => addDays(monday, offset) >= TODAY)
  return { data, monday, views: week.map(view), before: [], after: [] }
}

function setup(url: string) {
  const router = createMemoryRouter([{ path: '/plan', element: <PlanPage /> }, { path: '/stock/alimento/:id', element: <p>Ficha</p> }], {
    initialEntries: [url],
  })
  render(<RouterProvider router={router} />)
  return router
}
const field = () => screen.getByRole('searchbox', { name: 'Buscar un alimento en el plan' })

describe('Buscar en el plan', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 4, 12))
    mocks.loadShoppingStatic.mockReset()
    mocks.loadShoppingStatic.mockImplementation(async (_h: string, monday: string) => ok(statics(monday)))
    mocks.fetchStock.mockResolvedValue(
      ok([{ id: 's', foodId: FOODS.yogur.id, dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity: 2000 }]),
    )
  })
  afterEach(() => vi.useRealTimers())

  it('se abre desde «⋮», con el campo enfocado, y «Cerrar» vuelve al plan', async () => {
    const router = setup(`/plan?semana=${MONDAY}`)
    await userEvent.click(screen.getByRole('button', { name: 'Más acciones del plan' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Buscar en el plan' }))
    expect(field()).toHaveFocus()
    expect(router.state.location.search).toBe(`?semana=${MONDAY}&buscar=`)

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(router.state.location.search).toBe(`?semana=${MONDAY}`)
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('sin escribir ofrece lo que queda por comer; tocar uno lo busca', async () => {
    setup(`/plan?semana=${MONDAY}&buscar=`)
    expect(await screen.findByRole('heading', { name: 'Lo que queda por comer esta semana' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: new RegExp(`${FOODS.yogur.name}.*5 comidas`) }))
    expect(field()).toHaveValue(FOODS.yogur.name)
  })

  it('un resultado: totales, enlace a Stock con lo que sobra, días y lo pasado al final', async () => {
    setup(`/plan?semana=${MONDAY}&buscar=yogur`)
    expect((await screen.findByText(/^Quedan/)).textContent).toBe('Quedan 1.250 g en 5 comidas')
    expect(screen.getByRole('link', { name: /Hay 2\.000 g en casa: sobran 750 g/ })).toHaveAttribute('href', `/stock/alimento/${FOODS.yogur.id}`)
    const sections = screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'))
    expect(sections).toHaveLength(7)
    expect(sections[0]).toContain('4')
    expect(screen.getByRole('region', { name: sections[6]! })).toHaveTextContent('ya pasó, no cuenta')
    expect(within(screen.getByRole('region', { name: sections[0]! })).getByRole('link')).toHaveAttribute(
      'href',
      `/plan?semana=${MONDAY}&dia=${TODAY}&comida=snack`,
    )
  })

  it('varios coinciden: chips y cada fila dice qué alimento es', async () => {
    setup(`/plan?semana=${MONDAY}&buscar=a`)
    expect(await screen.findByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/alimentos con «a»/)).toBeInTheDocument()
  })

  it('nada: lo dice y la semana siguiente conserva lo escrito', async () => {
    const router = setup(`/plan?semana=${MONDAY}&buscar=espinacas`)
    expect(await screen.findByText('No hay «espinacas» esta semana')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Mirar la semana siguiente' }))
    expect(router.state.location.search).toBe(`?semana=${addDays(MONDAY, 7)}&buscar=espinacas`)
    expect(await screen.findByText('No hay «espinacas» esa semana')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /en casa/ })).not.toBeInTheDocument()
  })

  it('si no carga, deja reintentar', async () => {
    mocks.loadShoppingStatic.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup(`/plan?semana=${MONDAY}&buscar=yogur`)
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText(/^Quedan/)).toBeInTheDocument()
  })
})

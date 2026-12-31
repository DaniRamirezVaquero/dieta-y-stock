import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ALREADY_CONFIRMED } from '@/lib/catalogErrors'
import type { MealLog } from '@/lib/mealLogs'
import type { DayData } from '@/lib/today'
import { chosen, openCards } from '@/test/confirmChoice'
import { DAY, dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { ConfirmMealPage } from './ConfirmMealPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDayData: vi.fn(),
  confirmMeal: vi.fn(),
  fetchBatchPlan: vi.fn(),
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
vi.mock('@/lib/plan', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/plan')>()),
  fetchBatchPlan: mocks.fetchBatchPlan,
}))

type SentLine = { foodId?: string; quantity: number; userId?: string | null }
const sent = (): { logs: MealLog[]; lines: SentLine[] } => mocks.confirmMeal.mock.calls[0][1]
const loggedUsers = () => sent().logs.map((item) => item.userId)
const owners = () => [...new Set(sent().lines.map((line) => line.userId).filter(Boolean))].sort()

const withDay = (extra: Partial<DayData> = {}) =>
  mocks.fetchDayData.mockResolvedValue({ data: dayData(extra), error: null })
const lauraLog: MealLog = { userId: 'u2', status: 'eaten', awaySize: null, macros: null }
const lunchBy = (...logs: MealLog[]) => ({ confirmations: [{ date: DAY, meal: 'lunch' as const, missing: [], logs }] })
const lauraAway = { plan: { choices: [], personChoices: [], batches: [], away: [{ date: DAY, meal: 'lunch' as const, userId: 'u2' }] } }

function setup(query = '?para=yo') {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Pantalla Hoy</p> },
      { path: '/comida/:date/:meal', element: <ConfirmMealPage /> },
    ],
    { initialEntries: [`/comida/${DAY}/lunch${query}`] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const ALSO = 'Laura también: comió lo del plan'
const alsoBox = () => screen.queryByRole('checkbox', { name: new RegExp(`^${ALSO}`) })

describe('ConfirmMealPage desde «Mi día»', () => {
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    withDay()
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
  })

  it('pregunta solo por mí, en primera persona, con la casilla de la otra persona sin marcar', async () => {
    setup()

    expect(await screen.findByRole('button', { name: 'Comí' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Cómo comió Daniel' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Cómo comió Laura' })).not.toBeInTheDocument()
    expect(alsoBox()).not.toBeChecked()
  })

  it('sin la casilla manda solo lo mío y vuelve a «Mi día»', async () => {
    const user = userEvent.setup()
    const router = setup()
    await user.click(await screen.findByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect(loggedUsers()).toEqual(['u1'])
    expect(owners()).toEqual(['u1'])
    await waitFor(() => expect(router.state.location.search).toBe(`?dia=${DAY}`))
  })

  it('con la casilla, una sola llamada confirma a los dos con las salidas de cada uno', async () => {
    const user = userEvent.setup()
    setup()
    expect(await screen.findByRole('textbox', { name: /Pechuga de pollo/ })).toBeInTheDocument()
    await user.click(alsoBox()!)
    await openCards(user)
    // Sus principales se pueden corregir debajo de la casilla.
    expect(screen.getByRole('textbox', { name: 'Pechuga de pollo · Laura' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect(sent().logs.map((item) => [item.userId, item.status])).toEqual([
      ['u1', 'eaten'],
      ['u2', 'eaten'],
    ])
    expect(sent().logs[1].macros?.kcal).toBeGreaterThan(0)
    expect(owners()).toEqual(['u1', 'u2'])
  })

  it('lo que como yo va en primera persona', async () => {
    setup()

    expect(await screen.findByRole('list', { name: 'Lo que comí' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Lo que comió' })).not.toBeInTheDocument()
  })

  it('corregir lo de quien marco en «también» la deja ajustada solo a ella', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('checkbox', { name: new RegExp(`^${ALSO}`) }))
    await openCards(user)
    const field = screen.getByRole('textbox', { name: 'Pechuga de pollo · Laura' })
    await user.clear(field)
    await user.type(field, '999')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect(sent().logs.map((item) => item.status)).toEqual(['eaten', 'adjusted'])
    expect(sent().lines.find((line) => line.foodId === FOODS.pollo.id && line.userId === 'u2')?.quantity).toBe(999)
  })

  it('la casilla deja de decir «lo del plan» cuando se corrige lo suyo y vuelve al reescribir lo propuesto', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('checkbox', { name: new RegExp(`^${ALSO}`) }))
    await openCards(user)
    const field = screen.getByRole('textbox', { name: 'Pechuga de pollo · Laura' })
    const proposed = (field as HTMLInputElement).value

    await user.clear(field)
    await user.type(field, '999')
    expect(screen.getByRole('checkbox', { name: /^Laura también: comió lo corregido/ })).toBeChecked()

    await user.clear(field)
    await user.type(field, proposed)
    expect(screen.getByRole('checkbox', { name: new RegExp(`^${ALSO}`) })).toBeChecked()
  })

  it('con la casilla, si yo como fuera solo salen las suyas', async () => {
    const user = userEvent.setup()
    setup('?como=fuera&para=yo')
    await user.click(await screen.findByRole('checkbox', { name: new RegExp(`^${ALSO}`) }))
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect(sent().logs.map((item) => item.status)).toEqual(['away', 'eaten'])
    expect(owners()).toEqual(['u2'])
  })

  it('la casilla no sale si la otra persona come fuera según el plan', async () => {
    withDay(lauraAway)
    setup()

    await screen.findByRole('button', { name: /^Confirmar/ })
    expect(alsoBox()).not.toBeInTheDocument()
  })

  it('la casilla no sale si la otra persona ya ha confirmado', async () => {
    withDay(lunchBy(lauraLog))
    setup()

    await screen.findByRole('button', { name: /^Confirmar/ })
    expect(alsoBox()).not.toBeInTheDocument()
    expect(screen.getByText(': ya confirmado (comió esto)')).toBeInTheDocument()
  })

  it('si lo mío ya está confirmado, lo dice aunque a la otra persona le falte', async () => {
    withDay(lunchBy({ ...lauraLog, userId: 'u1' }))
    setup()

    expect(await screen.findByText('Ya has confirmado lo tuyo de esta comida.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a Hoy' })).toHaveAttribute('href', `/?dia=${DAY}`)
  })

  it('si la otra persona confirmó mientras tanto, avisa, recarga y quita la casilla', async () => {
    mocks.confirmMeal.mockResolvedValue({ data: null, error: { message: ALREADY_CONFIRMED } })
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('checkbox', { name: new RegExp(`^${ALSO}`) }))
    withDay(lunchBy(lauraLog))
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent(ALREADY_CONFIRMED)
    await waitFor(() => expect(alsoBox()).not.toBeInTheDocument())
  })

  it('sin ?para se pregunta por los dos, sin casilla, y vuelve a «Casa»', async () => {
    const user = userEvent.setup()
    const router = setup('')
    expect(await screen.findByRole('group', { name: 'Laura' })).toBeInTheDocument()
    expect(alsoBox()).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(router.state.location.search).toBe(`?dia=${DAY}&vista=casa`))
    expect(loggedUsers()).toEqual(['u1', 'u2'])
  })

  it('con ?para de otra persona pregunta solo por ella, sin casilla, y vuelve a «Casa»', async () => {
    withDay(lauraAway)
    const user = userEvent.setup()
    const router = setup('?para=u2')
    expect(await chosen('Laura')).toBe('away')
    expect(screen.queryByRole('group', { name: 'Cómo comió Daniel' })).not.toBeInTheDocument()
    expect(alsoBox()).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(router.state.location.search).toBe(`?dia=${DAY}&vista=casa`))
    expect(loggedUsers()).toEqual(['u2'])
  })

  it('si falla la carga, «Hoy» conserva la vista desde la que se venía', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: null, error: { message: 'x' } })
    setup('')

    expect(await screen.findByRole('link', { name: 'Hoy' })).toHaveAttribute('href', `/?dia=${DAY}&vista=casa`)
  })

  it('si falla la carga desde «Mi día», «Hoy» vuelve a «Mi día»', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: null, error: { message: 'x' } })
    setup()

    expect(await screen.findByRole('link', { name: 'Hoy' })).toHaveAttribute('href', `/?dia=${DAY}`)
  })

  it('«Otra cosa» lleva su registro y sus salidas a mi nombre', async () => {
    withDay({
      stock: [
        { id: 's1', foodId: FOODS.pollo.id, dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity: 450 },
      ],
    })
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Otra cosa' }))
    await user.click(screen.getByRole('button', { name: /Añadir plato, sobras o alimento/ }))
    await user.click(await screen.findByRole('button', { name: 'Pechuga de pollo' }))
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect(sent().logs.map((item) => [item.userId, item.status])).toEqual([['u1', 'other']])
    expect(sent().lines).toEqual([expect.objectContaining({ foodId: FOODS.pollo.id, userId: 'u1' })])
  })

  const carrot = {
    id: 's1', foodId: FOODS.zanahoria.id, dishId: null, location: 'fridge' as const, openedOn: DAY, listWeek: null,
    createdAt: '2026-11-01T10:00:00Z', quantity: 100,
  }

  it('el resto que cubre la parte pendiente de la otra persona no se pregunta como resto (bug 61)', async () => {
    withDay({ stock: [carrot] })
    setup()
    await screen.findByRole('button', { name: /^Confirmar/ })
    expect(screen.queryByRole('button', { name: /^Ya no queda/ })).not.toBeInTheDocument()
  })

  it('«Ya no queda» sube solo mi línea', async () => {
    withDay({ stock: [carrot], ...lauraAway })
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: /^Ya no queda/ }))
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect(sent().lines.filter((line) => line.foodId === FOODS.zanahoria.id)).toEqual([
      expect.objectContaining({ quantity: 100, userId: 'u1' }),
    ])
    expect(sent().logs[0].status).toBe('eaten')
  })

  const chicken = {
    id: 's1', foodId: FOODS.pollo.id, dishId: null, location: 'fridge' as const, openedOn: null, listWeek: null,
    createdAt: '2026-11-01T10:00:00Z', quantity: 450,
  }

  it('no ofrece congelar lo fresco si la otra persona aún puede comerlo', async () => {
    withDay({ stock: [chicken] })
    setup('?como=fuera&para=yo')

    await screen.findByRole('button', { name: 'Guardar' })
    expect(screen.queryByText('¿Congelas lo fresco?')).not.toBeInTheDocument()
  })

  it('con la otra persona también fuera, sí ofrece congelarlo', async () => {
    withDay({ stock: [chicken], ...lauraAway })
    setup('?como=fuera&para=yo')

    expect(await screen.findByText('¿Congelas lo fresco?')).toBeInTheDocument()
  })
})

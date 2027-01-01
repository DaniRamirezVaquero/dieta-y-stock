import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MealLog } from '@/lib/mealLogs'
import { macrosOfGrams } from '@/lib/nutrition'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, ingredient, main, makeDish, option, dishItem, slot } from '@/test/dayFixtures'
import { ConfirmMealPage } from './ConfirmMealPage'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchDayData: vi.fn(), confirmMeal: vi.fn() }))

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

// Issue 299: la patata y el aceite suman kcal y no tienen fila propia.
const DISH = makeDish('d-resto', 'Lentejas con verduras', [
  main(FOODS.pollo, 'main_protein'),
  main(FOODS.lentejas, 'main_carb'),
  ingredient(FOODS.patata, { role: 'peripheral', amount: 100, basis: 'serving', countsKcal: true }),
  ingredient(FOODS.aove, { role: 'staple', amount: 10, countsKcal: true }),
])
const HIDDEN = macrosOfGrams(FOODS.patata, 100).kcal + macrosOfGrams(FOODS.aove, 10).kcal

function withDish() {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const lunch = option('Lentejas con verduras', [dishItem(DISH)])
  const next = { ...diet, slots: [...diet.slots.filter((item) => item.meal !== 'lunch'), slot('lunch', [lunch])] }
  return dayData({ dishes: [...base.dishes, DISH], diets: [next], dietsById: new Map([[next.id, next]]) })
}

const logOf = (userId: string) => (mocks.confirmMeal.mock.calls[0][1].logs as MealLog[]).find((log) => log.userId === userId)!

type User = ReturnType<typeof userEvent.setup>
const remove = async (user: User, row: string) => {
  await user.click(screen.getByRole('button', { name: `Opciones de ${row} · Daniel` }))
  await user.click(await screen.findByRole('menuitem', { name: /^Quitar/ }))
}

function setup() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Pantalla Hoy</p> },
      { path: '/comida/:date/:meal', element: <ConfirmMealPage /> },
    ],
    { initialEntries: [`/comida/${DAY}/lunch?para=yo`] },
  )
  render(<RouterProvider router={router} />)
}

describe('ConfirmMealPage · «Resto del plato» (issue 299)', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T15:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: withDish(), error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
  })

  it('enseña lo que suma sin fila propia, y quitado deja de contar', async () => {
    const user = userEvent.setup()
    setup()
    expect(await screen.findByText(`≈ ${Math.round(HIDDEN)} kcal · patata, aove`)).toBeInTheDocument()

    await remove(user, 'Resto del plato')
    await remove(user, 'Lentejas')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())

    const log = logOf('u1')
    expect(log.status).toBe('adjusted')
    expect(log.detail?.restRemoved).toBe(true)
    // Solo queda el pollo.
    expect(log.macros!.carbs).toBeCloseTo(0, 5)
  })

  it('sin nada en el plato no deja confirmarlo como comido', async () => {
    const user = userEvent.setup()
    setup()
    await screen.findByText(/patata, aove/)
    await remove(user, 'Lentejas')
    await remove(user, 'Pechuga de pollo')
    await remove(user, 'Resto del plato')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Has quitado todo lo de tu plato')
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })
})

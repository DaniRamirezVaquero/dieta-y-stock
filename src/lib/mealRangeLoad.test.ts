import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dayData } from '@/test/dayData'
import { standardDiet } from '@/test/dayFixtures'

const mocks = vi.hoisted(() => ({
  fetchMembers: vi.fn(),
  fetchProfiles: vi.fn(),
  fetchMeasurements: vi.fn(),
  fetchDailyActivity: vi.fn(),
  fetchDiets: vi.fn(),
  fetchDiet: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
  fetchPlanRange: vi.fn(),
  fetchMealConfirmations: vi.fn(),
  fetchMealAdditions: vi.fn(),
}))
vi.mock('@/lib/foodExclusionsData', () => ({ fetchFoodExclusions: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/compensationData', () => ({
  fetchCompensations: vi.fn(async () => ({ data: { records: [], lightenings: [] }, error: null })),
}))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/targetPeriods', async (original) => ({
  ...(await original<object>()),
  fetchTargetPeriods: async () => ({ data: [], error: null }),
}))
vi.mock('@/lib/activity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/activity')>()),
  fetchDailyActivity: mocks.fetchDailyActivity,
}))
vi.mock('@/lib/household', () => ({ fetchMembers: mocks.fetchMembers }))
vi.mock('@/lib/profiles', () => ({
  fetchProfiles: mocks.fetchProfiles,
  fetchMeasurements: mocks.fetchMeasurements,
  fetchHouseholdMealTimes: async () => ({ data: new Map(), error: null }),
}))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  fetchDiets: mocks.fetchDiets,
  fetchDiet: mocks.fetchDiet,
}))
vi.mock('@/lib/foods', () => ({ fetchFoods: mocks.fetchFoods }))
vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDishes: mocks.fetchDishes,
}))
vi.mock('@/lib/plan', () => ({ fetchPlanRange: mocks.fetchPlanRange }))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealLogs')>()),
  fetchMealConfirmations: mocks.fetchMealConfirmations,
}))

vi.mock('@/lib/mealAdditions', () => ({ fetchMealAdditions: mocks.fetchMealAdditions }))
vi.mock('@/lib/extraMealsApi', () => ({ fetchExtraMeals: async () => ({ data: [], error: null }) }))

import { rangeMeals } from './mealRange'
import { loadRange } from './mealRangeLoad'

const ok = (data: unknown) => ({ data, error: null })
const fail = { data: null, error: { message: 'x' } }
// Domingo 8 y lunes 9: cruza dos semanas.
const DATES = ['2026-11-07', '2026-11-08', '2026-11-09']

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
  const data = dayData()
  mocks.fetchDailyActivity.mockResolvedValue(ok([]))
  mocks.fetchMembers.mockResolvedValue(ok(data.members))
  mocks.fetchProfiles.mockResolvedValue(ok(data.profiles))
  mocks.fetchMeasurements.mockResolvedValue(ok(data.measurements))
  mocks.fetchDiets.mockResolvedValue(ok(data.diets))
  mocks.fetchDiet.mockResolvedValue(ok(standardDiet()))
  mocks.fetchFoods.mockResolvedValue(ok(data.foods))
  mocks.fetchDishes.mockResolvedValue(ok(data.dishes))
  mocks.fetchPlanRange.mockResolvedValue(ok({ choices: [], personChoices: [], away: [], batches: [] }))
  mocks.fetchMealConfirmations.mockResolvedValue(ok([]))
  mocks.fetchMealAdditions.mockResolvedValue(ok([]))
})

describe('loadRange', () => {
  it('construye la vista de cada fecha y devuelve las confirmaciones', async () => {
    const confirmation = { date: '2026-11-08', meal: 'lunch', missing: [], logs: [] }
    mocks.fetchMealConfirmations.mockResolvedValue(ok([confirmation]))
    const result = await loadRange('h1', DATES)
    expect(result.data?.views.map((item) => item.date)).toEqual(DATES)
    expect(result.data?.views[0].view.menu.length).toBeGreaterThan(0)
    expect(result.data?.confirmations).toEqual([confirmation])
    expect(mocks.fetchMealConfirmations).toHaveBeenCalledWith('h1', '2026-11-07', '2026-11-09')
  })

  it('un rango que cruza dos semanas pide el plan de las dos enteras de una vez', async () => {
    const away = ['2026-11-02', '2026-11-09'].map((date) => ({ date, meal: 'lunch', userId: 'u1' }))
    mocks.fetchPlanRange.mockResolvedValue(ok({ choices: [], personChoices: [], away, batches: [] }))
    const result = await loadRange('h1', DATES)
    expect(mocks.fetchPlanRange.mock.calls).toEqual([['h1', '2026-11-02', '2026-11-15']])
    // buildDayView filtra por fecha: el lunes 9 ve su ausencia y el sábado 7 no.
    expect(result.data?.views[2].view.people[0].awayMeals).toEqual(['lunch'])
    expect(result.data?.views[0].view.people[0].awayMeals).toEqual([])
  })

  it('añade como resuelto lo de quien está fuera según el plan, sin pisar lo confirmado', async () => {
    const away = [
      { date: '2026-11-07', meal: 'lunch', userId: 'u1' },
      { date: '2026-11-07', meal: 'lunch', userId: 'u2' },
      { date: '2026-11-08', meal: 'lunch', userId: 'u2' },
    ]
    const log = { userId: 'u1', status: 'eaten', awaySize: null, macros: null }
    const real = { date: '2026-11-08', meal: 'lunch', missing: [], logs: [log] }
    mocks.fetchPlanRange.mockResolvedValue(ok({ choices: [], personChoices: [], away, batches: [] }))
    mocks.fetchMealConfirmations.mockResolvedValue(ok([real]))
    const result = await loadRange('h1', DATES, new Date('2026-11-10T10:00:00'))

    const [first, second] = result.data!.confirmations
    expect(result.data!.confirmations).toHaveLength(2)
    expect(first).toMatchObject({ date: '2026-11-07', meal: 'lunch', auto: true })
    expect(second.logs.map((item) => [item.userId, item.status])).toEqual([
      ['u1', 'eaten'],
      ['u2', 'away'],
    ])
    const summary = rangeMeals(result.data!.views, result.data!.confirmations, 'away', ['u1', 'u2'])
    expect(summary.already).toBe(2)
    expect(summary.meals.some((meal) => meal.meal === 'lunch' && meal.date !== '2026-11-09')).toBe(false)
  })

  it('carga lo añadido del rango y cada vista lo reparte por su fecha y su persona', async () => {
    const added = (date: string) => ({ id: date, date, meal: 'snack', userId: 'u1', foodId: 'f-huevo', grams: 60, kind: 'protein' })
    mocks.fetchMealAdditions.mockResolvedValue(ok([added('2026-11-08'), added('2026-11-09')]))
    const result = await loadRange('h1', DATES)
    expect(mocks.fetchMealAdditions).toHaveBeenCalledWith('h1', '2026-11-07', '2026-11-09')
    expect(result.data?.views.map((item) => item.view.people[0].additions.map((entry) => entry.date))).toEqual([[], ['2026-11-08'], ['2026-11-09']])
  })

  it('si lo añadido no carga, el rango carga igual', async () => {
    mocks.fetchMealAdditions.mockResolvedValue(fail)
    expect((await loadRange('h1', DATES)).error).toBeNull()
  })

  it('carga el detalle de cada dieta una vez', async () => {
    await loadRange('h1', DATES)
    expect(mocks.fetchDiet).toHaveBeenCalledTimes(1)
  })

  it('cualquier carga que falla es un error', async () => {
    mocks.fetchFoods.mockResolvedValue(fail)
    expect((await loadRange('h1', DATES)).error).not.toBeNull()
  })

  it('un fallo en el plan es un error', async () => {
    mocks.fetchPlanRange.mockResolvedValue(fail)
    expect((await loadRange('h1', DATES)).error).not.toBeNull()
  })

  it('un fallo al cargar las confirmaciones es un error', async () => {
    mocks.fetchMealConfirmations.mockResolvedValue(fail)
    expect((await loadRange('h1', DATES)).error).not.toBeNull()
  })

  it('un fallo al cargar el detalle de una dieta es un error', async () => {
    mocks.fetchDiet.mockResolvedValue(fail)
    expect((await loadRange('h1', DATES)).error).not.toBeNull()
  })

  it('si la actividad no carga, sigue sin ella', async () => {
    mocks.fetchDailyActivity.mockResolvedValue(fail)
    expect((await loadRange('h1', DATES)).data).not.toBeNull()
  })
})

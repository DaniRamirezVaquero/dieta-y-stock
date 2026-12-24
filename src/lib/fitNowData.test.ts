import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ loadHorizon: vi.fn(), fetchStock: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/horizonData', () => ({ loadHorizon: mocks.loadHorizon }))
vi.mock('@/lib/stock', async (original) => ({ ...(await original<object>()), fetchStock: mocks.fetchStock }))
vi.mock('@/lib/mealLogs', async (original) => ({ ...(await original<object>()), fetchMealConfirmations: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/extraMealsApi', async (original) => ({ ...(await original<object>()), fetchExtraMeals: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/foodSwaps', async (original) => ({ ...(await original<object>()), fetchFoodSwaps: async () => ({ data: [], error: null }) }))

import { DAY, dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { fetchFitNowData, FIT_NOW_LOAD_FAILED } from './fitNowData'

const horizon = () => {
  const data = dayData()
  return { ...data, dates: [DAY], additions: [], compensations: { records: [], lightenings: [] } }
}

beforeEach(() => {
  mocks.loadHorizon.mockReset().mockResolvedValue(horizon())
  mocks.fetchStock.mockReset().mockResolvedValue({
    data: [{ id: 's1', foodId: FOODS.yogur.id, dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity: 1000 }],
    error: null,
  })
})

describe('fetchFitNowData', () => {
  it('cruza el plan de la casa con el stock', async () => {
    const { data } = await fetchFitNowData('h1', DAY)
    expect(data!.surplus.get(FOODS.yogur.id)!.surplusG).toBe(750)
    expect(data!.candidates.has(FOODS.yogur.id)).toBe(true)
  })

  it('falla si no carga algo necesario o algo lanza', async () => {
    mocks.fetchStock.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await fetchFitNowData('h1', DAY)).error?.message).toBe(FIT_NOW_LOAD_FAILED)
    mocks.loadHorizon.mockResolvedValue(null)
    expect((await fetchFitNowData('h1', DAY)).error?.message).toBe(FIT_NOW_LOAD_FAILED)
    mocks.loadHorizon.mockRejectedValue(new Error('x'))
    expect((await fetchFitNowData('h1', DAY)).error?.message).toBe(FIT_NOW_LOAD_FAILED)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), fetchDayData: vi.fn(), fetchBatchPlan: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: mocks.rpc } }))
vi.mock('@/lib/today', () => ({ fetchDayData: mocks.fetchDayData }))
vi.mock('@/lib/plan', () => ({ fetchBatchPlan: mocks.fetchBatchPlan }))

import { DAY, dayData } from '@/test/dayData'
import { DEFAULTS_SYNC_FAILED, syncMealDefaults } from './mealDefaultsSync'

const ok = <T>(data: T) => ({ data, error: null })

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
  mocks.fetchDayData.mockImplementation(() => Promise.resolve(ok(dayData())))
  mocks.fetchBatchPlan.mockResolvedValue(ok({ meals: [], away: [] }))
  mocks.rpc.mockResolvedValue({ error: null })
})

describe('syncMealDefaults', () => {
  it('sube hoy y mañana en snake_case, con from_pot explícito y macros por persona', async () => {
    const result = await syncMealDefaults('h1', DAY)

    expect(result.error).toBeNull()
    expect(mocks.fetchDayData).toHaveBeenCalledTimes(2)
    expect(mocks.fetchDayData.mock.calls.map((call) => call[1])).toEqual([DAY, '2026-11-04'])
    const [name, args] = mocks.rpc.mock.calls[0]
    expect(name).toBe('sync_meal_defaults')
    expect(args).toMatchObject({ hid: 'h1', from_date: DAY, to_date: '2026-11-04' })
    const lunch = args.defaults.find((item: { date: string; meal: string }) => item.date === DAY && item.meal === 'lunch')
    expect(lunch.people.length).toBeGreaterThan(0)
    for (const person of lunch.people) {
      expect(person).toMatchObject({ status: 'eaten' })
      expect(typeof person.from_pot).toBe('boolean')
    }
    expect(lunch.basis).toEqual([])
  })

  it('falla en silencio (mensaje) si no carga un día, y no sube nada', async () => {
    mocks.fetchDayData.mockResolvedValueOnce({ data: null, error: 'x' })
    const result = await syncMealDefaults('h1', DAY)

    expect(result.error?.message).toBe(DEFAULTS_SYNC_FAILED)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('falla si el servidor rechaza la foto', async () => {
    mocks.rpc.mockResolvedValue({ error: { message: 'invalid_defaults' } })
    expect((await syncMealDefaults('h1', DAY)).error?.message).toBe(DEFAULTS_SYNC_FAILED)
  })
})

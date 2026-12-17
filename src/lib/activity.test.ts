import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: mocks.from } }))

import { activitySince, activityWindow, deriveActivity, fetchDailyActivity, type DailyActivity } from './activity'

const row = (day: string): DailyActivity => ({ userId: 'u1', day, activeKcal: 400, totalKcal: null, steps: null })
const iso = (n: number) => `2026-11-${String(n).padStart(2, '0')}`
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => iso(from + i))
const rows = (from: number, to: number) => range(from, to).map(row)

describe('activityWindow', () => {
  it('toma los 14 días que acaban ayer y no incluye el propio día', () => {
    expect(activityWindow(rows(1, 20), iso(20)).map((r) => r.day)).toEqual(range(6, 19))
  })

  it('un día futuro usa lo último que hay', () => {
    expect(activityWindow(rows(1, 20), iso(25)).map((r) => r.day)).toEqual(range(7, 20))
  })

  it('un día pasado solo ve lo anterior a él', () => {
    expect(activityWindow(rows(1, 12), iso(4)).map((r) => r.day)).toEqual(range(1, 3))
  })

  it('con datos de hace más de 14 días no usa nada', () => {
    expect(activityWindow(rows(1, 3), iso(20))).toEqual([])
  })

  it('sin filas, vacío; los huecos se respetan', () => {
    expect(activityWindow([], iso(10))).toEqual([])
    expect(activityWindow([row(iso(1)), row(iso(5))], iso(8)).map((r) => r.day)).toEqual([iso(1), iso(5)])
  })
})

describe('deriveActivity', () => {
  it('deriva totales − basal, descarta atípicos y da la mediana', () => {
    const days = [2200, 2255, 2300, 1700, 3500, null].map((totalKcal) => ({ totalKcal }))
    expect(deriveActivity(days, 1679)).toEqual({
      values: [521, 576, 621],
      discarded: 2,
      discardedDays: [
        { day: null, kcal: 21, reason: 'low' },
        { day: null, kcal: 1821, reason: 'high' },
      ],
      median: 576,
    })
  })

  it('sin totales no hay actividad', () => {
    expect(deriveActivity([{ totalKcal: null }], 1679)).toEqual({ values: [], discarded: 0, discardedDays: [], median: null })
  })

  it('con un número par de días promedia los dos centrales', () => {
    expect(deriveActivity([{ totalKcal: 2100 }, { totalKcal: 2300 }], 1700).median).toBe(500)
  })
})

describe('activitySince', () => {
  it('resta 30 días', () => {
    expect(activitySince('2026-11-14')).toBe('2026-10-15')
  })
})

describe('fetchDailyActivity', () => {
  beforeEach(() => mocks.from.mockReset())

  it('mapea las filas a camelCase', async () => {
    const gte = vi.fn().mockResolvedValue({
      data: [{ user_id: 'u1', day: '2026-11-10', active_kcal: 400, total_kcal: null, steps: 8000 }],
      error: null,
    })
    const eq = vi.fn(() => ({ gte }))
    mocks.from.mockReturnValue({ select: vi.fn(() => ({ eq })) })
    const { data } = await fetchDailyActivity('h1', '2026-10-15')
    expect(mocks.from).toHaveBeenCalledWith('daily_activity')
    expect(eq).toHaveBeenCalledWith('household_id', 'h1')
    expect(gte).toHaveBeenCalledWith('day', '2026-10-15')
    expect(data).toEqual([{ userId: 'u1', day: '2026-11-10', activeKcal: 400, totalKcal: null, steps: 8000 }])
  })

  it('devuelve el error de la base de datos', async () => {
    const gte = vi.fn().mockResolvedValue({ data: null, error: { message: 'boom' } })
    mocks.from.mockReturnValue({ select: vi.fn(() => ({ eq: vi.fn(() => ({ gte })) })) })
    expect((await fetchDailyActivity('h1', '2026-10-15')).error?.message).toBe('boom')
  })
})

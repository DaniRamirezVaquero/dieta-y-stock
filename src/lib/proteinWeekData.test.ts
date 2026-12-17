import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { needsConfirmation } from '@/lib/pendingMeals'
import { DAY, dayData } from '@/test/dayData'

const mocks = vi.hoisted(() => ({ loadRange: vi.fn(), query: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => mocks.query() } }))
vi.mock('@/lib/mealRangeLoad', () => ({ loadRange: mocks.loadRange }))

import { completeDaysOf, fetchShakeDays, loadProteinWeekData } from './proteinWeekData'

const view = buildDayView(dayData(), DAY)
const meals = view.menu.filter(needsConfirmation)
const USER = view.people[0].member.userId

const confirmation = (meal: MealConfirmation['meal'], userId = USER): MealConfirmation => ({
  date: DAY,
  meal,
  missing: [],
  logs: [{ userId, status: 'eaten', awaySize: null, macros: { kcal: 400, protein: 25, carbs: 40, fat: 10 } }],
})

beforeEach(() => {
  mocks.loadRange.mockReset()
  mocks.query.mockReset()
})

describe('completeDaysOf', () => {
  it('el día es completo cuando todas las comidas del plan tienen registro de la persona', () => {
    const all = meals.map((entry) => confirmation(entry.meal))
    expect(meals.length).toBeGreaterThan(1)
    expect(completeDaysOf([{ date: DAY, view }], all, USER)).toEqual([DAY])
  })

  it('con una comida sin registro no cuenta', () => {
    const missing = meals.slice(1).map((entry) => confirmation(entry.meal))
    expect(completeDaysOf([{ date: DAY, view }], missing, USER)).toEqual([])
  })

  it('una comida «Sin registrar» (macros null) no completa el día', () => {
    const all = meals.map((entry, index) => ({
      ...confirmation(entry.meal),
      logs: [{ userId: USER, status: 'unrecorded' as const, awaySize: null, macros: index === 0 ? null : { kcal: 1, protein: 1, carbs: 1, fat: 1 } }],
    }))
    expect(completeDaysOf([{ date: DAY, view }], all, USER)).toEqual([])
  })

  it('el registro de otra persona no vale', () => {
    const others = meals.map((entry) => confirmation(entry.meal, 'otra'))
    expect(completeDaysOf([{ date: DAY, view }], others, USER)).toEqual([])
  })

  it('una comida libre no pide registro: vale «normal»', () => {
    const free = { ...view, menu: view.menu.map((entry, index) => (index === 0 ? { ...entry, isFree: true } : entry)) }
    const rest = free.menu.filter(needsConfirmation).map((entry) => confirmation(entry.meal))
    expect(completeDaysOf([{ date: DAY, view: free }], rest, USER)).toEqual([DAY])
  })

  it('un día sin comidas que confirmar o sin la persona no cuenta', () => {
    expect(completeDaysOf([{ date: DAY, view: { ...view, menu: [] } }], [], USER)).toEqual([])
    expect(completeDaysOf([{ date: DAY, view: { ...view, people: [] } }], [], USER)).toEqual([])
  })
})

describe('loadProteinWeekData', () => {
  it('pide los 7 días anteriores a hoy', async () => {
    mocks.loadRange.mockResolvedValue({ data: { views: [], confirmations: [] }, error: null })

    const result = await loadProteinWeekData('h1', USER, '2026-12-05')

    expect(mocks.loadRange).toHaveBeenCalledWith('h1', [
      '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04',
    ])
    expect(result.data).toEqual({ confirmations: [], completeDays: [] })
  })

  it('propaga el fallo de la carga', async () => {
    mocks.loadRange.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await loadProteinWeekData('h1', USER, '2026-12-05')).error).not.toBeNull()
  })
})

describe('fetchShakeDays', () => {
  const chain = (result: unknown) => {
    const builder: Record<string, unknown> = {}
    for (const method of ['select', 'eq', 'gte', 'lte']) builder[method] = () => builder
    builder.then = (resolve: (value: unknown) => void) => resolve(result)
    return builder
  }

  it('da las fechas sin repetir ni nulas', async () => {
    mocks.query.mockReturnValue(
      chain({ data: [{ plan_date: '2026-12-01' }, { plan_date: '2026-12-01' }, { plan_date: null }, { plan_date: '2026-12-03' }], error: null }),
    )
    expect((await fetchShakeDays('h1', USER, 'whey', '2026-11-28', '2026-12-04')).data).toEqual(['2026-12-01', '2026-12-03'])
  })

  it('un error de la base da un fallo', async () => {
    mocks.query.mockReturnValue(chain({ data: null, error: { message: 'x' } }))
    expect((await fetchShakeDays('h1', USER, 'whey', '2026-11-28', '2026-12-04')).error).not.toBeNull()
  })
})

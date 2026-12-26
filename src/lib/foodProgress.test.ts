import { describe, expect, it } from 'vitest'
import { addDays } from '@/lib/dates'
import type { DailyActivity } from '@/lib/activity'
import type { DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { MealConfirmation, MealStatus } from '@/lib/mealLogs'
import { buildFoodReport, type Part } from './foodProgress'

const TODAY = '2026-12-17'
const USER = 'u1'
const TARGET = { kcal: 2000, bmrKcal: 1700, proteinG: 140, proteinMinG: 120, carbsG: 200, fatG: 66 }
const MEALS: MealType[] = ['lunch', 'dinner']

// Una vista mínima: dos comidas que piden confirmación y una persona con objetivo.
function view(planned = 140, ready = true): DayView {
  return {
    menu: MEALS.map((meal) => ({ meal, isFree: false, option: {} })),
    people: [
      {
        member: { userId: USER },
        status: ready ? { status: 'ready', target: TARGET } : { status: 'missingMeasurement' },
        portions: { planned: { kcal: 2000, protein: planned, carbs: 200, fat: 66 } },
        awayMeals: [],
        addedMacros: {},
        additions: [],
        mealTimes: {},
        profile: null,
      },
    ],
    catalog: { foods: new Map(), dishes: new Map() },
    confirmations: [],
  } as unknown as DayView
}

const log = (date: string, meal: MealType, protein: number | null, status: MealStatus = 'eaten'): MealConfirmation => ({
  date,
  meal,
  missing: [],
  logs: [
    {
      userId: USER,
      status,
      awaySize: null,
      macros: protein === null ? null : { kcal: protein * 14, protein, carbs: protein * 1.4, fat: protein * 0.47 },
    },
  ],
})
// Un día entero con `lunch` y `dinner` apuntados; el total de proteína se reparte 60/40.
const day = (date: string, total: number, dinnerStatus: MealStatus = 'eaten') => [
  log(date, 'lunch', total * 0.6),
  log(date, 'dinner', total * 0.4, dinnerStatus),
]
const D = (n: number) => `2026-12-${String(n).padStart(2, '0')}`
const views = (planned: Record<string, number> = {}) =>
  Array.from({ length: 28 }, (_, i) => {
    const date = addDays(TODAY, i - 28)
    return { date, view: view(planned[date] ?? 140) }
  })

const report = (confirmations: MealConfirmation[], extra: Partial<Parameters<typeof buildFoodReport>[0]> = {}) =>
  buildFoodReport({ views: views(), confirmations, activity: null, userId: USER, today: TODAY, period: 'week', now: new Date(`${TODAY}T12:00:00`), ...extra })
const text = (parts: Part[]) => parts.map((part) => part.text).join('')

describe('buildFoodReport', () => {
  it('cubre los 7 días anteriores a hoy y solo promedia los completos', () => {
    const result = report([...day(D(10), 140), ...day(D(11), 100), log(D(14), 'lunch', 50)])

    expect(result.from).toBe(D(10))
    expect(result.to).toBe(D(16))
    expect(result.days.map((item) => item.state)).toEqual(['complete', 'complete', 'incomplete', 'incomplete', 'incomplete', 'incomplete', 'incomplete'])
    expect(result.completeCount).toBe(2)
    expect(result.averages?.protein).toBeCloseTo(120)
    expect(result.target).toMatchObject({ proteinG: 140, proteinMinG: 120 })
  })

  it('un día con una comida «sin registrar» (sin macros) no es completo y se marca aparte', () => {
    const result = report([...day(D(10), 140), log(D(11), 'lunch', 70), log(D(11), 'dinner', null, 'unrecorded')])

    expect(result.incompleteDays).toContain(D(11))
    expect(result.completeCount).toBe(1)
    expect(text(result.patterns.at(-1)?.parts ?? [])).toMatch(/^6 días tienen comidas sin apuntar \(vie 11, sáb 12, dom 13, lun 14 y 2 más\): no cuentan en las medias\.$/)
  })

  it('nombra los días por debajo del objetivo y lo que tienen en común, y si el plan llegaba', () => {
    const result = report([...day(D(11), 118, 'away'), ...day(D(13), 112, 'away'), ...day(D(12), 135)])
    const [low, plan] = result.patterns.map((pattern) => text(pattern.parts))

    expect(low).toBe('2 días por debajo del objetivo (vie 11, 118 g; dom 13, 112 g). Los dos con la cena fuera.')
    expect(plan).toBe('En esos 2 días el plan sí llegaba: se comió menos de lo previsto.')
  })

  it('distingue los días en que el plan ya no llegaba', () => {
    const confirmations = [...day(D(11), 100), ...day(D(12), 100)]
    const planned = Object.fromEntries(views().map((item) => [item.date, 140]))
    const mixed = report(confirmations, { views: views({ ...planned, [D(11)]: 100 }) })
    const all = report(confirmations, { views: views({ ...planned, [D(11)]: 100, [D(12)]: 100 }) })

    expect(text(mixed.patterns[1].parts)).toBe('En 1 de esos 2 días el plan ya no llegaba; en 1, se comió menos de lo previsto.')
    expect(text(all.patterns[1].parts)).toBe('En esos 2 días el plan ya no llegaba: ni comiéndolo todo se llegaba al objetivo.')
  })

  it('con un solo día sin apuntar lo nombra en singular', () => {
    const all = Array.from({ length: 7 }, (_, i) => day(addDays(D(10), i), 140)).flat()
    const result = report(all.filter((item) => !(item.date === D(14) && item.meal === 'dinner')))

    expect(text(result.patterns.at(-1)?.parts ?? [])).toBe('El lun 14 tiene comidas sin apuntar: no cuenta en las medias.')
  })

  it('dice que no hay nada en común si los días por debajo del objetivo no comparten nada', () => {
    const result = report([...day(D(11), 100, 'away'), ...day(D(12), 100)])

    expect(text(result.patterns[0].parts)).toMatch(/Sin nada en común claro\.$/)
  })

  it('entreno común solo si hay Health Connect y todos los días por debajo del objetivo eran de entreno', () => {
    const rows = (days: number[]): DailyActivity[] =>
      Array.from({ length: 10 }, (_, i) => ({ userId: USER, day: D(1 + i), activeKcal: null, totalKcal: days.includes(1 + i) ? 3200 : 2100, steps: null }))
    const confirmations = [...day(D(5), 100), ...day(D(6), 100)]
    const train = report(confirmations, { activity: rows([5, 6]), period: 'month' })
    const mixed = report(confirmations, { activity: rows([5]), period: 'month' })
    const none = report(confirmations, { activity: null, period: 'month' })

    expect(text(train.patterns[0].parts)).toMatch(/Los dos con entreno\.$/)
    expect(text(mixed.patterns[0].parts)).toMatch(/Sin nada en común claro\.$/)
    expect(text(none.patterns[0].parts)).toMatch(/Sin nada en común claro\.$/)
  })

  it('sin días por debajo del objetivo lo dice', () => {
    expect(text(report(day(D(10), 140)).patterns[0].parts)).toBe('Ningún día por debajo del objetivo de proteína en este periodo.')
  })

  it('reparte la proteína por comida (media de los días completos)', () => {
    const result = report([...day(D(10), 100), ...day(D(11), 200)])

    expect(result.meals.map((meal) => [meal.meal, Math.round(meal.grams), meal.pct])).toEqual([
      ['lunch', 90, 100],
      ['dinner', 60, 67],
    ])
  })

  it('con 4 semanas son 28 días y sin objetivo no hay líneas', () => {
    const result = report(day(D(10), 140), { period: 'month', views: views().map((item) => ({ ...item, view: view(140, false) })) })

    expect(result.days).toHaveLength(28)
    expect(result.from).toBe('2026-11-19')
    expect(result.target).toBeNull()
    expect(result.patterns.map((pattern) => pattern.kind)).toEqual(['incomplete'])
  })

  it('los días fuera de las vistas cargadas quedan vacíos', () => {
    const result = report([], { views: [] })

    expect(result.days.every((item) => item.state === 'empty')).toBe(true)
    expect(result.averages).toBeNull()
    expect(result.completeCount).toBe(0)
  })
})

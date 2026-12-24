import { describe, expect, it, vi } from 'vitest'
import { addDays, isoWeekday } from '@/lib/dates'
import type { MealType } from '@/lib/dietLabels'
import type { ReaderDay, ReaderMealState } from '@/lib/readerReport'
import { dailyWeights, trendSeries } from '@/lib/weightTrend'
import { balanceDue, balanceWindow, findPatterns, isOffPlan, planSummary, scaleReport, weightSummary } from './progressBalance'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

// Jueves: la ventana va del jueves 26 de noviembre al miércoles 23 de diciembre.
const TODAY = '2026-12-24'
const { from, dates } = balanceWindow(TODAY)
const MEALS: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner']

type Edit = { states?: Partial<Record<MealType, ReaderMealState>>; protein?: number; kcal?: number; complete?: boolean; extra?: boolean }
const day = (date: string, edit: Edit = {}): ReaderDay => ({
  date,
  dietId: 'd',
  week: 1,
  meals: MEALS.map((meal) => ({ meal, state: edit.states?.[meal] ?? 'plan', planned: null, eaten: null, macros: null, approx: false })),
  extras: edit.extra ? [{ name: 'Turrón', time: '18:00', macros: null, approx: true }] : [],
  eaten: { kcal: edit.kcal ?? 2000, protein: edit.protein ?? 150, carbs: 200, fat: 60 },
  target: { kcal: 2000, protein: 150, carbs: 200, fat: 60, proteinMin: 120 },
  complete: edit.complete ?? true,
})
const days = (edit: (date: string, index: number) => Edit = () => ({})) => dates.map((date, index) => day(date, edit(date, index)))
const weekend = (date: string) => isoWeekday(date) >= 6
const items = (list: ReaderDay[]) => {
  const result = findPatterns(list)
  if (result.status !== 'ok') throw new Error('sin datos')
  return result.items
}

describe('la ventana', () => {
  it('son los 28 días hasta ayer', () => {
    expect(dates).toHaveLength(28)
    expect(from).toBe('2026-11-26')
    expect(dates.at(-1)).toBe('2026-12-23')
  })
})

describe('día fuera del plan', () => {
  it('cambiada, fuera, saltada o un extra; la comida libre no', () => {
    for (const state of ['changed', 'out', 'skipped'] as const) expect(isOffPlan(day(from, { states: { lunch: state } }))).toBe(true)
    expect(isOffPlan(day(from, { extra: true }))).toBe(true)
    const small = { name: 'Café', time: '18:00', macros: { kcal: 150, protein: 2, carbs: 10, fat: 5 }, approx: true }
    expect(isOffPlan({ ...day(from), extras: [small] })).toBe(false)
    expect(isOffPlan({ ...day(from), extras: [{ ...small, macros: { ...small.macros, kcal: 151 } }] })).toBe(true)
    expect(isOffPlan(day(from, { states: { lunch: 'free', dinner: 'unrecorded' } }))).toBe(false)
  })

  it('las libres y sin apuntar no cuentan en el porcentaje', () => {
    const summary = planSummary([day(from, { states: { lunch: 'free', snack: 'unrecorded', dinner: 'skipped' } })])
    expect(summary.all).toMatchObject({ onPlan: 1, meals: 2 })
  })
})

describe('patrones', () => {
  it('con menos de 7 días apuntados no inventa nada', () => {
    const list = days((_, index) => (index < 6 ? {} : { states: { breakfast: 'unrecorded', lunch: 'unrecorded', snack: 'unrecorded', dinner: 'unrecorded' } }))
    expect(findPatterns(list)).toEqual({ status: 'short', mealDays: 6 })
  })

  it('el fin de semana, con sus kcal de más', () => {
    const list = days((date) => (weekend(date) ? { states: { lunch: 'out', dinner: 'changed' }, kcal: 2310 } : {}))
    expect(items(list)[0]).toEqual({
      kind: 'weekend',
      title: 'Te sales sobre todo el fin de semana.',
      detail: 'Los sábados y domingos suman de media 310 kcal más al día que entre semana.',
    })
  })

  it('la comida que más te saltas, con la proteína que faltó', () => {
    const list = days((_, index) => (index < 3 ? { states: { snack: 'skipped' }, protein: 136 } : {}))
    expect(items(list)).toContainEqual({
      kind: 'meal',
      title: 'La merienda es la que más te saltas.',
      detail: '3 de 28 meriendas. Esos días te quedaste 14 g por debajo en proteína.',
    })
  })

  it('con empate o una sola vez no señala ninguna comida', () => {
    const tie = days((_, index) => (index < 2 ? { states: { lunch: 'changed', dinner: 'changed' } } : {}))
    expect(items(tie).some((item) => item.kind === 'meal')).toBe(false)
    expect(items(days((_, index) => (index === 0 ? { states: { lunch: 'changed' } } : {})))).toEqual([])
  })

  it('comer fuera y proteína: desde 2 días y 5 g de diferencia', () => {
    const out = (count: number, protein: number) => days((_, index) => (index < count ? { states: { dinner: 'out' }, protein } : {}))
    expect(items(out(6, 128))).toContainEqual({ kind: 'eatingOut', title: 'Cuando comes fuera, baja la proteína.', detail: 'De media, 22 g menos ese día (6 días).' })
    expect(items(out(1, 100)).some((item) => item.kind === 'eatingOut')).toBe(false)
    expect(items(out(6, 147)).some((item) => item.kind === 'eatingOut')).toBe(false)
  })
})

// Pesajes diarios hasta hoy; el día siguiente a uno de `bumps` marca de más.
const series = (kgOn: (date: string) => number | null) =>
  trendSeries(
    dailyWeights(
      Array.from({ length: 60 }, (_, index) => addDays(TODAY, index - 59)).flatMap((measuredOn) => {
        const weightKg = kgOn(measuredOn)
        return weightKg === null ? [] : [{ measuredOn, weightKg, source: 'renpho' as const }]
      }),
    ),
  )

describe('peso', () => {
  it('compara la tendencia de hoy con la de hace 4 semanas', () => {
    const summary = weightSummary(series((date) => (date <= from ? 80 : 78)), TODAY)
    expect(summary).toMatchObject({ sinceKg: 80, wholeWindow: true })
    expect(summary?.changeKg).toBeLessThan(-1)
  })

  it('sin pesajes en el periodo no compara, y si empiezan tarde no habla de 4 semanas', () => {
    expect(weightSummary(series((date) => (date < from ? 80 : null)), TODAY)).toBeNull()
    expect(weightSummary(series((date) => (date > addDays(from, 10) ? 80 : null)), TODAY)?.wholeWindow).toBe(false)
  })
})

describe('báscula y comida', () => {
  const offEvery5 = (_: string, index: number): Edit => (index % 5 === 0 ? { states: { dinner: 'out' } } : {})
  const off = dates.filter((_, index) => index % 5 === 0)
  const bumped = series((date) => (off.includes(addDays(date, -1)) ? 80.8 : 80))
  const report = (list: ReaderDay[], weights = bumped) => scaleReport({ series: weights, days: list, today: TODAY, goal: 'lose_fat' })

  it('sin 12 pesajes o sin 14 días enteros solo dice cuántos hay', () => {
    expect(report(days(offEvery5), series((date) => (date > addDays(TODAY, -8) ? 80 : null)))).toEqual({ status: 'short', weighIns: 8, fullDays: 28 })
    expect(report(days((_, index) => ({ complete: index < 7 })))).toMatchObject({ status: 'short', fullDays: 7 })
  })

  it('la subida de la mañana siguiente se va: agua y comida en tránsito', () => {
    const result = report(days(offEvery5))
    if (result.status !== 'ok') throw new Error('sin datos')
    expect(result.offDays).toEqual(off)
    expect(result.nextDay?.samples).toBe(6)
    expect(result.nextDay?.kg).toBeGreaterThan(0.5)
    expect(result.thirdDay?.kg).toBeLessThan((result.nextDay?.kg ?? 0) / 2)
    expect(result.transit).toBe(true)
  })

  it('a los tres días solo cuentan las salidas sin otra justo detrás', () => {
    const result = report(days((_, index) => (index < 10 ? { states: { dinner: 'out' } } : {})))
    if (result.status !== 'ok') throw new Error('sin datos')
    expect(result.nextDay?.samples).toBe(10)
    // Solo la última de la racha, y con una muestra no se da la cifra.
    expect(result.thirdDay).toBeNull()
    expect(result.transit).toBe(false)
  })

  it('con menos de 3 pesajes después no da ninguna cifra', () => {
    const result = report(days((_, index) => (index < 2 ? { extra: true } : {})))
    if (result.status !== 'ok') throw new Error('sin datos')
    expect(result.nextDay).toBeNull()
  })

  it('semana a semana: % según el plan, cambio de tendencia y «sin dato» con menos de 3 pesajes', () => {
    const weights = series((date) => (date >= addDays(from, 7) && date < addDays(from, 13) ? null : date < addDays(from, 14) ? 80 : 79))
    const result = report(
      days((_, index) => (index >= 14 && index < 21 ? { states: { lunch: 'out', dinner: 'out' } } : {})),
      weights,
    )
    if (result.status !== 'ok') throw new Error('sin datos')
    expect(result.weeks.map((week) => week.pct)).toEqual([100, 100, 50, 100])
    expect(result.weeks[1].changeKg).toBeNull()
    expect(result.weeks[2].changeKg).toBeLessThan(0)
    // Las semanas seguidas no bajaron más: se cuenta lo que pasó y se dice que no se ve relación.
    expect(result.weeksText).toContain('no se ve una relación clara')
  })

  it('sin semanas de los dos tipos no las compara', () => {
    const result = report(days())
    if (result.status !== 'ok') throw new Error('sin datos')
    expect(result.weeksText).toBeNull()
  })
})

describe('cuándo toca', () => {
  it('con fecha de revisión pasada, hasta que haya una desde ese día', () => {
    expect(balanceDue('2026-12-20', TODAY, ['2026-12-19'])).toBe(true)
    expect(balanceDue('2026-12-20', TODAY, ['2026-12-20'])).toBe(false)
  })

  it('con fecha futura, el ciclo empieza 14 días antes', () => {
    expect(balanceDue('2026-12-30', TODAY, ['2026-12-15'])).toBe(true)
    expect(balanceDue('2026-12-30', TODAY, ['2026-12-16'])).toBe(false)
  })

  it('sin fecha, o con una muy lejana, si no hay ninguna en los últimos 14 días', () => {
    for (const next of [null, '2027-02-01']) {
      expect(balanceDue(next, TODAY, ['2026-12-10'])).toBe(true)
      expect(balanceDue(next, TODAY, ['2026-12-11'])).toBe(false)
      expect(balanceDue(next, TODAY, [])).toBe(true)
    }
  })
})

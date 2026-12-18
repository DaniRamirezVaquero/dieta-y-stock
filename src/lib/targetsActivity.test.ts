import { describe, expect, it } from 'vitest'
import type { DailyActivity } from '@/lib/activity'
import type { Measurement, Profile } from '@/lib/profiles'
import { computeDailyTarget, targetFor, type TargetInput } from './targets'

// Katch-McArdle: 80 kg al 20 % → 64 kg de masa magra → basal 370 + 21,6 × 64 = 1752,4 kcal.
const INPUT: TargetInput = {
  sex: 'male',
  birthDate: '1990-05-10',
  heightCm: 180,
  activityLevel: 'light',
  goalAdjustmentPct: 0,
  proteinGPerKg: 2,
  proteinMinGPerKg: 1.6,
  fatGPerKg: 0.8,
  weightKg: 80,
  bodyFatPct: 20,
}
const ON = new Date(2026, 10, 14, 12)
// Las kcal totales de un día cuya actividad derivada (totales − basal de 1752,4) es `kcal`.
const BASAL = 1752.4
const day = (kcal: number, extra: { day?: string } = {}) => ({ totalKcal: BASAL + kcal, ...extra })

describe('computeDailyTarget con actividad medida', () => {
  it('sin actividad medida usa el factor del nivel', () => {
    const target = computeDailyTarget({ ...INPUT, activityDays: null }, ON)
    expect(target.tdeeKcal).toBe(Math.round(BASAL * 1.375))
    expect(target.activity).toEqual({ source: 'level' })
  })

  it('con 6 días válidos usa basal × 1,1 + la mediana de totales − basal', () => {
    const target = computeDailyTarget({ ...INPUT, activityDays: Array(6).fill(day(420)) }, ON)
    expect(target.tdeeKcal).toBe(Math.round(BASAL * 1.1 + 420))
    expect(target.activity).toEqual({ source: 'measured', activeKcal: 420, days: 6, discarded: 0, lastDay: null })
  })

  it('con menos de 5 días válidos cae al nivel y lo marca como insuficiente', () => {
    const target = computeDailyTarget({ ...INPUT, activityDays: Array(4).fill(day(420)) }, ON)
    expect(target.tdeeKcal).toBe(Math.round(BASAL * 1.375))
    expect(target.activity).toEqual({ source: 'insufficient', days: 4, discarded: 0 })
  })

  it('un día atípico no mueve el objetivo: la mediana lo ignora y el descarte lo cuenta', () => {
    const days = [day(400), day(420), day(440), day(460), day(480), day(5000), day(10)]
    const { activity } = computeDailyTarget({ ...INPUT, activityDays: days }, ON)
    expect(activity).toEqual({ source: 'measured', activeKcal: 440, days: 5, discarded: 2, lastDay: null })
  })

  it('las kcal activas no cuentan: sin totales no hay actividad ese día', () => {
    const days = Array(7).fill({ activeKcal: 1072, totalKcal: null })
    expect(computeDailyTarget({ ...INPUT, activityDays: days }, ON).activity).toEqual({ source: 'insufficient', days: 0, discarded: 0 })
  })

  it('los días sin ningún dato no cuentan', () => {
    const days = [...Array(4).fill(day(400)), { totalKcal: null }]
    expect(computeDailyTarget({ ...INPUT, activityDays: days }, ON).activity).toEqual({ source: 'insufficient', days: 4, discarded: 0 })
  })

  it('caso real 6–13-12-2026: totales medios de 2.255 kcal dan ~2.300 kcal de gasto, no ~2.940', () => {
    // Basal 1.679 (la de Health Connect); gasto = 1.679 × 1,1 + mediana de (total − basal).
    const bmrInput = { ...INPUT, bodyFatPct: null, weightKg: 70, heightCm: 175, sex: 'male' as const }
    const base = computeDailyTarget({ ...bmrInput, activityDays: null }, ON).bmrKcal
    const totals = [2180, 2255, 2310, 2200, 2290, 2255, 2300, 2255]
    const target = computeDailyTarget({ ...bmrInput, activityDays: totals.map((totalKcal) => ({ totalKcal })) }, ON)
    expect(target.tdeeKcal).toBeLessThan(base * 1.1 + 700)
    expect(target.tdeeKcal).toBeGreaterThan(2000)
  })

  it('recuerda el último día con dato', () => {
    const days = Array.from({ length: 5 }, (_, i) => day(400, { day: `2026-11-0${i + 1}` }))
    expect(computeDailyTarget({ ...INPUT, activityDays: days }, ON).activity).toMatchObject({ lastDay: '2026-11-05' })
  })

  it('también funciona sin % de grasa (Mifflin)', () => {
    const target = computeDailyTarget({ ...INPUT, bodyFatPct: null, activityDays: Array(7).fill(day(500)) }, ON)
    expect(target.method).toBe('mifflin_st_jeor')
  })
})

const PROFILE: Profile = {
  userId: 'u1',
  sex: 'male',
  birthDate: '1990-05-10',
  heightCm: 180,
  activityLevel: 'light',
  useHealthActivity: false,
  goal: 'maintain',
  goalAdjustmentPct: 0,
  proteinGPerKg: 2,
  proteinMinGPerKg: 1.6,
  fatGPerKg: 0.8,
  lunchSharePct: 55,
  shakeEnabled: false,
  shakeMeal: 'snack',
  shakeFoodId: null,
  shakeReplacesMeal: false,
}
const MEASUREMENT: Measurement = {
  id: 'm1',
  userId: 'u1',
  measuredOn: '2026-11-10',
  source: 'manual',
  weightKg: 80,
  bodyFatPct: 20,
  muscleMassKg: null,
  boneMassKg: null,
  waterPct: null,
  visceralFat: null,
  deviceBmrKcal: null,
  waistCm: null,
  hipCm: null,
  chestCm: null,
  bicepsRightCm: null,
  bicepsLeftCm: null,
  quadRightCm: null,
  quadLeftCm: null,
  gluteCm: null,
  notes: null,
}
const ACTIVITY: DailyActivity[] = Array.from({ length: 7 }, (_, i) => ({
  userId: 'u1',
  day: `2026-11-${String(7 + i).padStart(2, '0')}`,
  activeKcal: 1000,
  totalKcal: BASAL + 420,
  steps: null,
}))

describe('targetFor con actividad', () => {
  it('sin useHealthActivity ignora la actividad y no cambia nada', () => {
    const withData = targetFor(PROFILE, [MEASUREMENT], ON, ACTIVITY)
    const without = targetFor(PROFILE, [MEASUREMENT], ON)
    expect(withData).toEqual(without)
    expect(withData.status === 'ready' && withData.target.activity).toEqual({ source: 'level' })
  })

  it('con useHealthActivity usa solo la actividad de esa persona', () => {
    const other = ACTIVITY.map((row) => ({ ...row, userId: 'u2', totalKcal: 9000 }))
    const status = targetFor({ ...PROFILE, useHealthActivity: true }, [MEASUREMENT], ON, [...ACTIVITY, ...other])
    expect(status.status === 'ready' && status.target.activity).toEqual({ source: 'measured', activeKcal: 420, days: 7, discarded: 0, lastDay: '2026-11-13' })
  })

  it('con useHealthActivity y sin datos cae al nivel como insuficiente', () => {
    const status = targetFor({ ...PROFILE, useHealthActivity: true }, [MEASUREMENT], ON)
    expect(status.status === 'ready' && status.target.activity).toEqual({ source: 'insufficient', days: 0, discarded: 0 })
  })

  it('si la actividad no se pudo cargar (null) lo dice, distinto de «sin datos»', () => {
    const status = targetFor({ ...PROFILE, useHealthActivity: true }, [MEASUREMENT], ON, null)
    expect(status.status === 'ready' && status.target.activity).toEqual({ source: 'unavailable' })
    expect(status.status === 'ready' && status.target.tdeeKcal).toBe(Math.round(1752.4 * 1.375))
  })

  it('con null y sin useHealthActivity no cambia nada (nivel)', () => {
    const status = targetFor(PROFILE, [MEASUREMENT], ON, null)
    expect(status.status === 'ready' && status.target.activity).toEqual({ source: 'level' })
  })

  it('las filas con los tres valores a null no cuentan como día con dato', () => {
    const empty = ACTIVITY.map((row, i) => (i < 4 ? { ...row, activeKcal: null, totalKcal: null } : row))
    const status = targetFor({ ...PROFILE, useHealthActivity: true }, [MEASUREMENT], ON, empty)
    expect(status.status === 'ready' && status.target.activity).toEqual({ source: 'insufficient', days: 3, discarded: 0 })
  })
})

describe('targetFor: peso y % de grasa de medidas distintas', () => {
  const newWeightNoFat: Measurement = { ...MEASUREMENT, id: 'm2', measuredOn: '2026-11-12', source: 'health_connect', weightKg: 79, bodyFatPct: null }

  it('peso nuevo sin grasa + grasa de hace 2 días → sigue en Katch-McArdle con el peso de tendencia', () => {
    const status = targetFor(PROFILE, [MEASUREMENT, newWeightNoFat], ON)
    expect(status.status).toBe('ready')
    if (status.status !== 'ready') return
    expect(status.target.method).toBe('katch_mcardle')
    expect(status.target.leanMassKg).toBeCloseTo((80 - 0.19) * 0.8) // tendencia: 80 kg y 79 kg dos días después (α = 1 − 0,9²)
    expect(status.measuredOn).toBe('2026-11-12')
    expect(status.bodyFatOn).toBe('2026-11-10')
  })

  it('grasa de hace 40 días → Mifflin-St Jeor', () => {
    const old = { ...MEASUREMENT, measuredOn: '2026-10-03' }
    const status = targetFor(PROFILE, [old, newWeightNoFat], ON)
    expect(status.status === 'ready' && status.target.method).toBe('mifflin_st_jeor')
    expect(status.status === 'ready' && status.bodyFatOn).toBeNull()
  })

  it('si la medida más reciente trae grasa, la fecha de la grasa es la suya', () => {
    const status = targetFor(PROFILE, [MEASUREMENT], ON)
    expect(status.status === 'ready' && status.bodyFatOn).toBe('2026-11-10')
  })
})

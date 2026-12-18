import { describe, expect, it } from 'vitest'
import type { DailyActivity } from './activity'
import { importedSummary } from './healthImported'
import type { Measurement } from './profiles'

const iso = (n: number) => `2026-11-${String(n).padStart(2, '0')}`
const TODAY = iso(20)

const day = (n: number, activeKcal: number | null, extra: Partial<DailyActivity> = {}): DailyActivity => ({
  userId: 'u1',
  day: iso(n),
  activeKcal,
  totalKcal: null,
  steps: null,
  ...extra,
})

const measure = (n: number, extra: Partial<Measurement> = {}): Measurement => ({
  id: `m${n}`,
  userId: 'u1',
  measuredOn: iso(n),
  source: 'health_connect',
  weightKg: 72.4,
  bodyFatPct: 18.2,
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
  ...extra,
})

describe('importedSummary', () => {
  // Un día con totales (lo que usa el objetivo) y, opcionalmente, kcal activas duplicadas.
  const full = (n: number, totalKcal: number, activeKcal: number | null = null) => day(n, activeKcal, { totalKcal })

  it('con la basal lista los días atípicos de la ventana y su motivo; sin basal no', () => {
    // Basal 1.679: 2.255 → 576 (vale), 3.200 → 1.521 (alto), 1.700 → 21 (bajo).
    const rows = [full(17, 2255), full(18, 3200), full(19, 1700)]
    const summary = importedSummary(rows, [], 'u1', TODAY, 1679)
    expect(summary.discardedDays).toEqual([
      { day: iso(18), kcal: 1521, reason: 'high' },
      { day: iso(19), kcal: 21, reason: 'low' },
    ])
    expect(importedSummary(rows, [], 'u1', TODAY).discardedDays).toEqual([])
  })

  it('sin nada de Health Connect está vacío', () => {
    const summary = importedSummary([], [measure(19, { source: 'manual' })], 'u1', TODAY)
    expect(summary).toEqual({
      state: 'empty',
      averageActiveKcal: null,
      averageTotalKcal: null,
      daysWithData: 0,
      discardedDays: [],
      minDays: 5,
      windowDays: 14,
      enough: false,
      lastActivityDay: null,
      lastMeasurement: null,
    })
  })

  it('media de kcal totales de la ventana de 14 días que acaba ayer; las activas, solo como diagnóstico', () => {
    const rows = [full(2, 9999), ...[6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map((n) => full(n, n === 19 ? 2600 : 2200, 1072))]
    const summary = importedSummary(rows, [], 'u1', TODAY)
    expect(summary.state).toBe('ready')
    expect(summary.daysWithData).toBe(14)
    expect(summary.averageTotalKcal).toBeCloseTo((2200 * 13 + 2600) / 14)
    expect(summary.averageActiveKcal).toBeCloseTo(1072)
    expect(summary.enough).toBe(true)
    expect(summary.lastActivityDay).toBe(iso(19))
  })

  it('con 4 días con totales está por debajo del mínimo; con 5, llega', () => {
    const four = [16, 17, 18, 19].map((n) => full(n, 2200))
    expect(importedSummary(four, [], 'u1', TODAY)).toMatchObject({ state: 'insufficient', daysWithData: 4, enough: false })
    const five = [15, ...[16, 17, 18, 19]].map((n) => full(n, 2200))
    expect(importedSummary(five, [], 'u1', TODAY)).toMatchObject({ state: 'ready', daysWithData: 5, averageTotalKcal: 2200 })
  })

  it('un día con solo kcal activas no cuenta como día con datos (el objetivo no las usa)', () => {
    const rows = [15, 16, 17, 18, 19].map((n) => (n === 15 ? day(n, 600) : full(n, 2200)))
    expect(importedSummary(rows, [], 'u1', TODAY)).toMatchObject({ state: 'insufficient', daysWithData: 4, enough: false, averageActiveKcal: 600 })
  })

  it('no cuenta los días de otra persona, pero sí usa todos los datos para el último día recibido', () => {
    const rows = [
      full(18, 2100, 300),
      day(19, null, { steps: 8000 }),
      day(20, null, { totalKcal: 2100 }),
      day(19, 999, { userId: 'u2', totalKcal: 5000 }),
      day(21, 999, { userId: 'u2' }),
    ]
    const summary = importedSummary(rows, [], 'u1', TODAY)
    expect(summary).toMatchObject({ state: 'insufficient', daysWithData: 1, averageActiveKcal: 300, averageTotalKcal: 2100 })
    expect(summary.lastActivityDay).toBe(iso(20))
  })

  it('las filas con todo a null no son datos', () => {
    const summary = importedSummary([day(19, null)], [], 'u1', TODAY)
    expect(summary.state).toBe('empty')
    expect(summary.lastActivityDay).toBeNull()
  })

  it('con datos de hace más de 14 días la ventana queda vacía, pero se ve el último día', () => {
    const summary = importedSummary([full(1, 2200, 500), full(2, 2200, 500)], [], 'u1', TODAY)
    expect(summary).toMatchObject({ state: 'insufficient', daysWithData: 0, averageActiveKcal: null, lastActivityDay: iso(2) })
  })

  it('última medida: la más reciente de Health Connect de esa persona', () => {
    const summary = importedSummary(
      [],
      [
        measure(12, { weightKg: 73 }),
        measure(18, { weightKg: 72.1, bodyFatPct: null }),
        measure(19, { source: 'manual', weightKg: 70 }),
        measure(20, { userId: 'u2', weightKg: 60 }),
      ],
      'u1',
      TODAY,
    )
    expect(summary.state).toBe('insufficient')
    expect(summary.lastMeasurement).toEqual({ measuredOn: iso(18), weightKg: 72.1, bodyFatPct: null })
  })
})

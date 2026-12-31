import { describe, expect, it } from 'vitest'
import { addDays } from '@/lib/dates'
import type { TargetPeriod } from '@/lib/targetPeriods'
import {
  dailyWeights,
  expectedRate,
  lastObjectiveChange,
  progressVerdict,
  trendLine,
  trendSeries,
  trendWeightOn,
  weeklyRate,
  type Recomposition,
  type WeighIn,
} from '@/lib/weightTrend'

const START = '2026-11-01'
const day = (offset: number) => addDays(START, offset)
const weigh = (offset: number, weightKg: number, source: WeighIn['source'] = 'renpho'): WeighIn => ({ measuredOn: day(offset), weightKg, source })
// Un pesaje al día desde START con pendiente fija (kg por día).
const linear = (days: number, start: number, perDay: number): WeighIn[] =>
  Array.from({ length: days }, (_, index) => weigh(index, start + perDay * index))

describe('tendencia EWMA', () => {
  it('queda un pesaje por día: el último de la lista', () => {
    const result = dailyWeights([weigh(0, 80), weigh(0, 79), weigh(1, 78, 'tanita')])

    expect(result).toEqual([
      { day: day(0), weightKg: 79, tanita: false },
      { day: day(1), weightKg: 78, tanita: true },
    ])
  })

  it('arranca en el primer pesaje y se acerca con α 0,1 al día siguiente', () => {
    const series = trendSeries(dailyWeights([weigh(0, 80), weigh(1, 79)]))

    expect(series.map((point) => point.trendKg)).toEqual([80, 79.9])
  })

  it('con un hueco de k días usa α = 1 − 0,9^k', () => {
    const series = trendSeries(dailyWeights([weigh(0, 80), weigh(3, 79)]))

    expect(series[1].trendKg).toBeCloseTo(80 - (1 - 0.9 ** 3), 10)
  })

  it('trendWeightOn ignora los pesajes posteriores al día y es null sin ninguno', () => {
    const data = [weigh(0, 80), weigh(5, 70)]

    expect(trendWeightOn(data, day(2))).toBe(80)
    expect(trendWeightOn(data, day(-1))).toBeNull()
  })
})

describe('ritmo de 14 días', () => {
  it('con un descenso lineal da su pendiente en kg y % por semana', () => {
    const data = linear(15, 80, -0.05)
    const rate = weeklyRate(trendSeries(dailyWeights(data)), day(14))

    expect(rate.status).toBe('ok')
    if (rate.status === 'ok') {
      expect(rate.kgPerWeek).toBeLessThan(0)
      expect(rate.kgPerWeek).toBeGreaterThan(-0.35)
      expect(rate.pctPerWeek).toBeCloseTo((rate.kgPerWeek / rate.trendKg) * 100, 10)
      expect(rate.weighIns).toBe(14)
    }
  })

  it('no es fiable con menos de 6 pesajes en los 14 días', () => {
    const data = [weigh(0, 80), weigh(4, 79.8), weigh(9, 79.6), weigh(13, 79.4), weigh(14, 79.2)]
    const rate = weeklyRate(trendSeries(dailyWeights(data)), day(14))

    expect(rate).toMatchObject({ status: 'short', weighIns: 4 })
  })

  it('no es fiable sin 14 días de historia aunque haya 6 pesajes', () => {
    const rate = weeklyRate(trendSeries(dailyWeights(linear(8, 80, -0.05))), day(7))

    expect(rate.status).toBe('short')
  })

  it('no es fiable si el último pesaje es viejo', () => {
    const rate = weeklyRate(trendSeries(dailyWeights(linear(15, 80, -0.05))), day(20))

    expect(rate.status).toBe('short')
  })
})

describe('ritmo esperado', () => {
  it('Dani con −10 % espera unos 0,3 %/semana (~0,24 kg)', () => {
    const expected = expectedRate(2650, -10, 77.8)

    expect(expected.kgPerWeek).toBeCloseTo(-0.241, 2)
    expect(expected.pctPerWeek).toBeCloseTo(-0.31, 2)
  })
})

describe('línea de «Hoy»', () => {
  it('sale con ritmo fiable y no sin él', () => {
    expect(trendLine(linear(15, 80, -0.05), day(14))).toMatchObject({ kgPerWeek: expect.any(Number) })
    expect(trendLine(linear(5, 80, -0.05), day(4))).toBeNull()
  })
})

const okRate = (pctPerWeek: number) => ({ status: 'ok' as const, kgPerWeek: (pctPerWeek * 78) / 100, pctPerWeek, trendKg: 78, weighIns: 14 })
const base = { expected: expectedRate(2650, -10, 78), adjustmentPct: -10, changeOn: null, today: day(30), recomposition: null }

describe('veredicto', () => {
  it('sin pesajes lo dice', () => {
    expect(progressVerdict({ ...base, rate: { status: 'short', weighIns: 0, trendKg: null, reason: { kind: 'weighIns' } } }).kind).toBe('noData')
  })

  it('sin ritmo fiable cuenta cuántos pesajes llevas', () => {
    const verdict = progressVerdict({ ...base, rate: { status: 'short', weighIns: 4, trendKg: 62, reason: { kind: 'weighIns' } } })

    expect(verdict.kind).toBe('short')
    expect(verdict.detail).toContain('4 de 6 pesajes')
  })

  it('sin objetivo calculable no compara, solo cuenta el ritmo', () => {
    const verdict = progressVerdict({ ...base, expected: null, rate: okRate(-0.4) })

    expect(verdict.kind).toBe('noGoal')
    expect(verdict.detail).toBe('Tu ritmo: −0,31 kg/sem · −0,40 %/sem.')
  })

  it('dentro de [0,5×; 1,5×] del esperado: al ritmo de su objetivo', () => {
    expect(progressVerdict({ ...base, rate: okRate(-0.41) }).title).toBe('Vas al ritmo de tu objetivo')
    expect(progressVerdict({ ...base, rate: okRate(-0.2) }).kind).toBe('onTrack')
  })

  it('por debajo, más lento; por encima, más rápido', () => {
    expect(progressVerdict({ ...base, rate: okRate(-0.05) }).title).toBe('Va más lento de lo previsto')
    expect(progressVerdict({ ...base, rate: okRate(0.2) }).kind).toBe('slower')
    expect(progressVerdict({ ...base, rate: okRate(-0.7) }).title).toBe('Va más rápido de lo previsto')
  })

  it('perder más de un 1 %/semana es siempre demasiado rápido, y es el único aviso', () => {
    const verdict = progressVerdict({ ...base, adjustmentPct: -25, expected: expectedRate(2650, -25, 78), rate: okRate(-1.2) })

    expect(verdict).toMatchObject({ kind: 'tooFast', tone: 'warning' })
  })

  it('mantener: |ritmo| ≤ 0,15 %/semana es «Estable»', () => {
    const maintain = { ...base, adjustmentPct: 0, expected: expectedRate(2650, 0, 78) }

    expect(progressVerdict({ ...maintain, rate: okRate(0.1) }).title).toBe('Estable')
    expect(progressVerdict({ ...maintain, rate: okRate(0.4) }).kind).toBe('faster')
  })

  it('los 7 primeros días tras cambiar el objetivo no cuentan', () => {
    const verdict = progressVerdict({ ...base, changeOn: day(26), rate: okRate(-0.4) })

    expect(verdict.kind).toBe('settling')
    expect(progressVerdict({ ...base, changeOn: day(23), rate: okRate(-0.4) }).kind).toBe('onTrack')
  })

  it('si el peso va lento pero la cintura baja, dice posible recomposición', () => {
    const recomposition: Recomposition = { waistDropCm: 2.4, bodyFatDropPts: null, revisions: 3 }
    const verdict = progressVerdict({ ...base, recomposition, rate: okRate(-0.04) })

    expect(verdict.kind).toBe('recomposition')
    expect(verdict.title).toBe('El peso apenas baja, pero la cintura sí: posible recomposición')
    expect(verdict.detail).toBe('Cintura −2,4 cm en 3 revisiones.')
  })

  it('la recomposición no tapa un peso que ya va al ritmo ni uno demasiado rápido', () => {
    const recomposition: Recomposition = { waistDropCm: 3, bodyFatDropPts: 2.5, revisions: 3 }

    expect(progressVerdict({ ...base, recomposition, rate: okRate(-0.3) }).kind).toBe('onTrack')
    expect(progressVerdict({ ...base, recomposition, rate: okRate(-1.3) }).kind).toBe('tooFast')
  })
})

describe('veredicto de otra persona', () => {
  it('habla en tercera persona', () => {
    const verdict = progressVerdict({ ...base, rate: okRate(-0.41), own: false })

    expect(verdict.title).toBe('Va al ritmo de su objetivo')
    expect(verdict.detail).toMatch(/^Su objetivo/)
  })

  it('con historial pero pocos pesajes recientes no dice que falten datos sin más', () => {
    const rate = { status: 'short' as const, weighIns: 1, trendKg: 62, reason: { kind: 'weighIns' as const } }

    const verdict = progressVerdict({ ...base, rate, own: false })

    expect(verdict.title).toBe('Faltan pesajes recientes para ver el ritmo')
    expect(verdict.detail).not.toMatch(/Pésate/)
  })
})

describe('último cambio de objetivo', () => {
  const period = (startsOn: string, endsOn: string | null, userId = 'u1'): TargetPeriod => ({
    id: startsOn,
    userId,
    name: 'Etapa',
    startsOn,
    endsOn,
    goalAdjustmentPct: -15,
    proteinGPerKg: null,
    fatGPerKg: null,
  })

  it('es el inicio de la etapa o el día siguiente a su fin, el más reciente que ya pasó', () => {
    const periods = [period('2026-11-01', '2026-11-30'), period('2026-12-20', null), period('2026-10-01', '2026-10-15', 'u2')]

    expect(lastObjectiveChange(periods, 'u1', '2026-12-10')).toBe('2026-12-01')
    expect(lastObjectiveChange(periods, 'u1', '2026-12-21')).toBe('2026-12-20')
    expect(lastObjectiveChange(periods, 'u1', '2026-10-20')).toBeNull()
  })
})

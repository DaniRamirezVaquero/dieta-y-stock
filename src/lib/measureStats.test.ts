import { describe, expect, it } from 'vitest'
import {
  changeBetween,
  compareLast,
  measureGroups,
  metricById,
  metricSeries,
  periodStart,
  recompositionSignal,
  revisionDays,
  seriesSegments,
} from '@/lib/measureStats'
import type { Measurement } from '@/lib/profiles'

const measure = (measuredOn: string, over: Partial<Measurement> = {}): Measurement => ({
  id: `${measuredOn}-${over.source ?? 'tanita'}`,
  userId: 'u1',
  measuredOn,
  source: 'tanita',
  weightKg: 78,
  bodyFatPct: null,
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
  ...over,
})
const metric = (id: string) => {
  const found = metricById(id)
  if (!found) throw new Error(id)
  return found
}

describe('series por fuente', () => {
  const data = [
    measure('2026-12-01', { bodyFatPct: 19, source: 'tanita', waistCm: 87 }),
    measure('2026-12-05', { bodyFatPct: 17, source: 'renpho' }),
    measure('2026-12-14', { bodyFatPct: 17.2, source: 'tanita', waistCm: 85 }),
  ]

  it('el % graso de la Tanita no se mezcla con el de casa', () => {
    expect(metricSeries(data, metric('grasa')).map((point) => point.value)).toEqual([19, 17.2])
    expect(metricSeries(data, metric('grasa-casa')).map((point) => point.value)).toEqual([17])
  })

  it('la grasa en kg sale del peso y del % graso', () => {
    expect(metricSeries(data, metric('grasa-kg'))[0].value).toBeCloseTo(14.82, 2)
  })

  it('los perímetros valen de cualquier fuente y un día sin valor no sale', () => {
    expect(metricSeries(data, metric('cintura')).map((point) => point.day)).toEqual(['2026-12-01', '2026-12-14'])
  })
})

describe('huecos', () => {
  it('la línea se corta si una revisión de la fuente no trae la medida', () => {
    const data = [
      measure('2026-10-05', { waistCm: 90, hipCm: 100 }),
      measure('2026-10-19', { hipCm: 100 }),
      measure('2026-11-02', { waistCm: 89, hipCm: 99 }),
    ]
    const waist = metric('cintura')
    const segments = seriesSegments(metricSeries(data, waist), revisionDays(data, waist))

    expect(segments.map((segment) => segment.map((point) => point.day))).toEqual([['2026-10-05'], ['2026-11-02']])
  })

  it('sin revisión en medio los puntos siguen unidos', () => {
    const data = [measure('2026-10-05', { waistCm: 90 }), measure('2026-11-02', { waistCm: 89 })]
    const waist = metric('cintura')

    expect(seriesSegments(metricSeries(data, waist), revisionDays(data, waist))).toHaveLength(1)
  })
})

describe('cambios y ruido', () => {
  it('menos de 2 puntos o 2 cm es ruido: «≈» y neutro', () => {
    expect(changeBetween(metric('grasa'), 17.6, 17.2, 'lose_fat')).toMatchObject({ text: '≈ −0,4 pt', tone: 'noise' })
    expect(changeBetween(metric('cintura'), 85, 84.1, 'lose_fat')).toMatchObject({ text: '≈ −0,9 cm', tone: 'noise' })
  })

  it('fuera del ruido y a favor de quien pierde grasa va en verde; en contra, neutro', () => {
    expect(changeBetween(metric('grasa'), 19.5, 17.2, 'lose_fat')).toMatchObject({ text: '−2,3 pt', tone: 'good' })
    expect(changeBetween(metric('grasa'), 17.2, 19.5, 'lose_fat')).toMatchObject({ text: '+2,3 pt', tone: 'plain' })
    expect(changeBetween(metric('grasa'), 19.5, 17.2, 'maintain').tone).toBe('plain')
  })

  it('los kg y el nivel visceral no tienen umbral: neutros y sin «≈»', () => {
    expect(changeBetween(metric('peso'), 78, 77.6, 'lose_fat')).toMatchObject({ text: '−0,4 kg', tone: 'plain' })
    expect(changeBetween(metric('visceral'), 9, 8, 'lose_fat').text).toBe('−1')
    expect(changeBetween(metric('hueso'), 3.2, 3.2, null).text).toBe('0,0 kg')
  })
})

describe('tarjetas por fuente', () => {
  it('agrupa en Tanita, Casa y Perímetros y omite los grupos vacíos', () => {
    const data = [
      measure('2026-11-30', { bodyFatPct: 17.6, muscleMassKg: 61, waistCm: 84.7 }),
      measure('2026-12-14', { bodyFatPct: 17.2, muscleMassKg: 61.2, waistCm: 84.1 }),
      measure('2026-12-17', { source: 'health_connect', weightKg: 77.2 }),
    ]
    const groups = measureGroups(data, 'lose_fat')

    expect(groups.map((group) => group.title)).toEqual(['Tanita', 'Báscula de casa', 'Perímetros'])
    expect(groups[0].summary).toBe('2 revisiones')
    expect(groups[0].cards.map((card) => card.metric.label)).toEqual(['% graso', 'Grasa', 'Músculo'])
    expect(groups[1].cards.map((card) => card.metric.label)).toEqual(['Peso'])
    expect(groups[0].cards[0].vsPrevious?.text).toBe('≈ −0,4 pt')
    expect(measureGroups([measure('2026-12-17', { source: 'renpho' })], null).map((group) => group.title)).toEqual(['Báscula de casa'])
  })

  it('con una sola medida no hay cambio', () => {
    const [group] = measureGroups([measure('2026-12-14', { bodyFatPct: 17.2 })], null)

    expect(group.cards[0].vsPrevious).toBeNull()
  })
})

describe('comparar', () => {
  const points = [
    { id: 'a', day: '2026-10-05', value: 36.3 },
    { id: 'b', day: '2026-11-02', value: 36.8 },
    { id: 'c', day: '2026-12-14', value: 37.1 },
  ]

  it('la última frente a la anterior, la primera o una fecha elegida', () => {
    const biceps = metric('cintura')

    expect(compareLast(points, biceps, null, 'previous')?.from.id).toBe('b')
    expect(compareLast(points, biceps, null, 'first')?.from.id).toBe('a')
    expect(compareLast(points, biceps, null, 'other', '2026-11-02')?.from.id).toBe('b')
    expect(compareLast(points, biceps, null, 'other', '2026-01-01')).toBeNull()
    expect(compareLast(points.slice(-1), biceps, null, 'first')).toBeNull()
  })
})

describe('recomposición y periodos', () => {
  it('la cintura que baja ≥ 2 cm en 3 revisiones es señal; menos, no', () => {
    const waist = (day: string, cm: number) => measure(day, { waistCm: cm })

    expect(recompositionSignal([waist('2026-10-01', 87), waist('2026-11-01', 86), waist('2026-12-01', 84.6)])).toEqual({
      waistDropCm: expect.closeTo(2.4, 5),
      bodyFatDropPts: null,
      revisions: 3,
    })
    expect(recompositionSignal([waist('2026-10-01', 85), waist('2026-11-01', 84.5), waist('2026-12-01', 84)])).toBeNull()
    expect(recompositionSignal([waist('2026-11-01', 86), waist('2026-12-01', 80)])).toBeNull()
  })

  it('el % graso cuenta solo el de la Tanita', () => {
    const fat = (day: string, pct: number, source: Measurement['source'] = 'tanita') => measure(day, { bodyFatPct: pct, source })
    const signal = recompositionSignal([fat('2026-10-01', 20), fat('2026-10-15', 25, 'renpho'), fat('2026-11-01', 19), fat('2026-12-01', 17.5)])

    expect(signal?.bodyFatDropPts).toBeCloseTo(2.5, 5)
  })

  it('4 semanas y 3 meses empiezan 28 y 91 días antes; «todo» no corta', () => {
    expect(periodStart('4w', '2026-12-17')).toBe('2026-11-19')
    expect(periodStart('3m', '2026-12-17')).toBe('2026-09-17')
    expect(periodStart('all', '2026-12-17')).toBeNull()
  })
})

describe('perímetros nuevos (fase 43 C)', () => {
  const data = [
    measure('2026-11-02', { chestCm: 103.5, bicepsRightCm: 36.6, bicepsLeftCm: 35.9 }),
    measure('2026-11-16', { waistCm: 85 }),
    measure('2026-12-14', { chestCm: 104, bicepsRightCm: 37.1, bicepsLeftCm: 36.4, quadRightCm: 58, quadLeftCm: 57.2, gluteCm: 101.5 }),
  ]

  it('bíceps lleva dos series y su diferencia', () => {
    const biceps = metric('biceps')
    expect(metricSeries(data, biceps).map((point) => point.value)).toEqual([36.6, 37.1])
    expect(metricSeries(data, biceps, 'second').map((point) => point.value)).toEqual([35.9, 36.4])
    const card = measureGroups(data, null)
      .find((group) => group.group === 'girth')
      ?.cards.find((item) => item.metric.id === 'biceps')
    expect(card?.pairDiff).toBe(0.7)
    expect(card?.lastSecond?.value).toBe(36.4)
  })

  it('una medida sin lado izquierdo ese día no inventa la diferencia', () => {
    const card = measureGroups([measure('2026-12-14', { bicepsRightCm: 37 })], null)
      .find((group) => group.group === 'girth')
      ?.cards.find((item) => item.metric.id === 'biceps')
    expect(card?.pairDiff).toBeNull()
  })

  it('la revisión sin pecho deja un hueco en su gráfica', () => {
    const chest = metric('pecho')
    const points = metricSeries(data, chest)
    expect(seriesSegments(points, revisionDays(data, chest))).toHaveLength(2)
  })

  it('las series de un solo lado no existen en una medida sin par', () => {
    expect(metricSeries(data, metric('pecho'), 'second')).toEqual([])
  })

  it('el glúteo y el pecho salen en el grupo de perímetros', () => {
    const ids = measureGroups(data, null)
      .find((group) => group.group === 'girth')
      ?.cards.map((card) => card.metric.id)
    expect(ids).toEqual(expect.arrayContaining(['cintura', 'pecho', 'gluteo', 'biceps', 'cuadriceps']))
  })
})

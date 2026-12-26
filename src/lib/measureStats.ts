import { addDays, formatDayRecent } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { hasGirths } from '@/lib/girths'
import type { Measurement } from '@/lib/profiles'
import type { Recomposition } from '@/lib/weightTrend'
import type { BodyGoal } from '@/lib/targets'

// Fase 43 B: las medidas que hay en body_measurements, agrupadas por fuente. Cada gráfica usa una sola fuente
// (Tanita con Tanita, casa con casa) y nunca se mezclan en un cálculo.
export type MetricGroup = 'tanita' | 'home' | 'girth'
export type MetricUnit = 'kg' | '%' | 'nivel' | 'cm'

type MetricField =
  | 'weightKg'
  | 'bodyFatPct'
  | 'fatMassKg'
  | 'muscleMassKg'
  | 'visceralFat'
  | 'waterPct'
  | 'boneMassKg'
  | 'waistCm'
  | 'hipCm'
  | 'chestCm'
  | 'gluteCm'
  | 'bicepsRightCm'
  | 'bicepsLeftCm'
  | 'quadRightCm'
  | 'quadLeftCm'

export type MetricDef = {
  // Es la dirección de la pantalla de detalle.
  id: string
  group: MetricGroup
  field: MetricField
  // Bíceps y cuádriceps van en dos series (derecho en `field`, izquierdo aquí) y se comparan con su diferencia.
  pairField?: MetricField
  label: string
  title: string
  unit: MetricUnit
  // Cifras del valor y del cambio.
  digits: number
  // Unidad del cambio: los puntos de % se dicen «pt».
  changeUnit: string
  // Un cambio por debajo de esto está dentro del ruido del aparato (criterio prudente, sin valor validado).
  noise: number | null
  // Si bajar es lo que busca quien pierde grasa; solo entonces un cambio fuera del ruido se pinta a favor.
  lowerIsBetter: boolean
}

export const NOISE_PCT_POINTS = 2
export const NOISE_CM = 2

export const METRICS: readonly MetricDef[] = [
  { id: 'grasa', group: 'tanita', field: 'bodyFatPct', label: '% graso', title: '% de grasa', unit: '%', digits: 1, changeUnit: 'pt', noise: NOISE_PCT_POINTS, lowerIsBetter: true },
  { id: 'grasa-kg', group: 'tanita', field: 'fatMassKg', label: 'Grasa', title: 'Grasa corporal', unit: 'kg', digits: 1, changeUnit: 'kg', noise: null, lowerIsBetter: false },
  { id: 'musculo', group: 'tanita', field: 'muscleMassKg', label: 'Músculo', title: 'Masa muscular', unit: 'kg', digits: 1, changeUnit: 'kg', noise: null, lowerIsBetter: false },
  { id: 'visceral', group: 'tanita', field: 'visceralFat', label: 'Grasa visceral', title: 'Grasa visceral', unit: 'nivel', digits: 0, changeUnit: '', noise: null, lowerIsBetter: false },
  { id: 'agua', group: 'tanita', field: 'waterPct', label: 'Agua', title: 'Agua', unit: '%', digits: 1, changeUnit: 'pt', noise: NOISE_PCT_POINTS, lowerIsBetter: false },
  { id: 'hueso', group: 'tanita', field: 'boneMassKg', label: 'Masa ósea', title: 'Masa ósea', unit: 'kg', digits: 1, changeUnit: 'kg', noise: null, lowerIsBetter: false },
  { id: 'peso', group: 'home', field: 'weightKg', label: 'Peso', title: 'Peso', unit: 'kg', digits: 1, changeUnit: 'kg', noise: null, lowerIsBetter: false },
  { id: 'grasa-casa', group: 'home', field: 'bodyFatPct', label: '% graso', title: '% de grasa (estimado)', unit: '%', digits: 1, changeUnit: 'pt', noise: NOISE_PCT_POINTS, lowerIsBetter: true },
  { id: 'cintura', group: 'girth', field: 'waistCm', label: 'Cintura', title: 'Cintura', unit: 'cm', digits: 1, changeUnit: 'cm', noise: NOISE_CM, lowerIsBetter: true },
  { id: 'cadera', group: 'girth', field: 'hipCm', label: 'Cadera', title: 'Cadera', unit: 'cm', digits: 1, changeUnit: 'cm', noise: NOISE_CM, lowerIsBetter: false },
  { id: 'pecho', group: 'girth', field: 'chestCm', label: 'Pecho', title: 'Pecho', unit: 'cm', digits: 1, changeUnit: 'cm', noise: NOISE_CM, lowerIsBetter: false },
  { id: 'gluteo', group: 'girth', field: 'gluteCm', label: 'Glúteo', title: 'Glúteo', unit: 'cm', digits: 1, changeUnit: 'cm', noise: NOISE_CM, lowerIsBetter: false },
  { id: 'biceps', group: 'girth', field: 'bicepsRightCm', pairField: 'bicepsLeftCm', label: 'Bíceps', title: 'Bíceps', unit: 'cm', digits: 1, changeUnit: 'cm', noise: NOISE_CM, lowerIsBetter: false },
  { id: 'cuadriceps', group: 'girth', field: 'quadRightCm', pairField: 'quadLeftCm', label: 'Cuádriceps', title: 'Cuádriceps', unit: 'cm', digits: 1, changeUnit: 'cm', noise: NOISE_CM, lowerIsBetter: false },
]

export const metricById = (id: string): MetricDef | undefined => METRICS.find((metric) => metric.id === id)

export const GROUP_TITLE: Record<MetricGroup, string> = { tanita: 'Tanita', home: 'Báscula de casa', girth: 'Perímetros' }

const inGroup = (measurement: Measurement, group: MetricGroup): boolean =>
  group === 'tanita' ? measurement.source === 'tanita' : group === 'home' ? measurement.source !== 'tanita' : true

function valueOf(measurement: Measurement, field: MetricField): number | null {
  if (field === 'fatMassKg') {
    return measurement.bodyFatPct === null ? null : (measurement.weightKg * measurement.bodyFatPct) / 100
  }
  return measurement[field]
}

export type SeriesPoint = { id: string; day: string; value: number }

export type Side = 'main' | 'second'

// Los valores de una medida en su fuente, de más antiguo a más nuevo; un día sin valor no sale (hueco, no cero).
// `second` es el lado izquierdo de bíceps y cuádriceps.
export function metricSeries(measurements: readonly Measurement[], metric: MetricDef, side: Side = 'main'): SeriesPoint[] {
  const field = side === 'second' ? metric.pairField : metric.field
  if (!field) return []
  return measurements
    .filter((item) => inGroup(item, metric.group))
    .flatMap((item) => {
      const value = valueOf(item, field)
      return value === null ? [] : [{ id: item.id, day: item.measuredOn, value }]
    })
    .sort((a, b) => a.day.localeCompare(b.day))
}

// Los días en que la fuente de la medida tuvo alguna revisión: si ese día no trae la medida, la gráfica deja un hueco.
export function revisionDays(measurements: readonly Measurement[], metric: MetricDef): string[] {
  const days = measurements
    .filter((item) => inGroup(item, metric.group))
    .filter((item) => (metric.group === 'girth' ? hasGirths(item) : true))
    .map((item) => item.measuredOn)
  return [...new Set(days)].sort()
}

// Tramos de la serie sin saltarse una revisión: entre dos puntos con una revisión sin la medida, la línea se corta.
export function seriesSegments(points: readonly SeriesPoint[], revisions: readonly string[]): SeriesPoint[][] {
  const segments: SeriesPoint[][] = []
  for (const point of points) {
    const current = segments[segments.length - 1]
    const previous = current?.[current.length - 1]
    const gap = previous !== undefined && revisions.some((day) => day > previous.day && day < point.day)
    if (current && !gap) current.push(point)
    else segments.push([point])
  }
  return segments
}

export type ChangeTone = 'noise' | 'good' | 'plain'
export type Change = { delta: number; text: string; tone: ChangeTone; withinNoise: boolean }

// El cambio de `from` a `to`: dentro del ruido va neutro y con «≈»; a favor del objetivo (solo quien pierde grasa) y fuera del ruido, en verde.
export function changeBetween(metric: MetricDef, from: number, to: number, goal: BodyGoal | null): Change {
  const factor = 10 ** metric.digits
  const delta = Math.round((to - from) * factor) / factor
  const withinNoise = metric.noise !== null && Math.abs(delta) < metric.noise
  const number = formatSigned(delta, metric.digits)
  const text = `${withinNoise ? '≈ ' : ''}${number}${metric.changeUnit ? ` ${metric.changeUnit}` : ''}`
  const favorable = goal === 'lose_fat' && metric.lowerIsBetter && delta < 0
  return { delta, text, tone: withinNoise ? 'noise' : favorable ? 'good' : 'plain', withinNoise }
}

export type MetricCard = {
  metric: MetricDef
  last: SeriesPoint
  count: number
  // Bíceps y cuádriceps: el último valor del lado izquierdo (el del mismo día que `last`; null si ese día no se midió).
  lastSecond: SeriesPoint | null
  // Derecho − izquierdo del último día que traen los dos.
  pairDiff: number | null
  // Frente a la medida anterior y a la primera (en el lado derecho si es un par); null si solo hay una.
  vsPrevious: Change | null
  vsFirst: Change | null
}

export function metricCard(measurements: readonly Measurement[], metric: MetricDef, goal: BodyGoal | null): MetricCard | null {
  const points = metricSeries(measurements, metric)
  const last = points.at(-1)
  if (!last) return null
  const previous = points.at(-2)
  const first = points[0]
  const second = metricSeries(measurements, metric, 'second')
  const lastSecond = second.find((point) => point.day === last.day) ?? null
  return {
    metric,
    last,
    lastSecond,
    pairDiff: lastSecond ? Math.round(Math.abs(last.value - lastSecond.value) * 10) / 10 : null,
    count: points.length,
    vsPrevious: previous ? changeBetween(metric, previous.value, last.value, goal) : null,
    vsFirst: previous ? changeBetween(metric, first.value, last.value, goal) : null,
  }
}

export type MeasureGroupView = { group: MetricGroup; title: string; summary: string; cards: MetricCard[] }

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

// Los grupos con alguna medida, en el orden Tanita · Casa · Perímetros.
export function measureGroups(measurements: readonly Measurement[], goal: BodyGoal | null): MeasureGroupView[] {
  const groups: MetricGroup[] = ['tanita', 'home', 'girth']
  return groups.flatMap((group) => {
    const cards = METRICS.filter((metric) => metric.group === group).flatMap((metric) => metricCard(measurements, metric, goal) ?? [])
    if (cards.length === 0) return []
    const days = new Set(measurements.filter((item) => inGroup(item, group)).map((item) => item.measuredOn))
    const girthDays = new Set(
      measurements.filter(hasGirths).map((item) => item.measuredOn),
    )
    const summary =
      group === 'home' ? plural(days.size, 'pesaje', 'pesajes') : plural(group === 'girth' ? girthDays.size : days.size, 'revisión', 'revisiones')
    return [{ group, title: GROUP_TITLE[group], summary, cards }]
  })
}

// «Hoy» o «14 dic»; el último dato de casa es del día.
export function cardDateLabel(card: MetricCard, today: string): string {
  const day = card.last.day === today ? 'Hoy' : formatDayRecent(card.last.day, today)
  if (card.pairDiff !== null) return `${day} · dif. ${formatDecimal(card.pairDiff, card.metric.digits)} cm`
  return card.metric.group === 'home' && card.metric.field === 'bodyFatPct' ? `${day} · estimado` : day
}

// ---- Comparar ----

export type CompareMode = 'previous' | 'first' | 'other'

export type Comparison = { from: SeriesPoint; to: SeriesPoint; change: Change }

// La última medida frente a la anterior, la primera o la de otra fecha; null si no hay con qué.
export function compareLast(points: readonly SeriesPoint[], metric: MetricDef, goal: BodyGoal | null, mode: CompareMode, otherDay?: string): Comparison | null {
  const to = points.at(-1)
  if (!to) return null
  const from = mode === 'previous' ? points.at(-2) : mode === 'first' ? points[0] : points.find((point) => point.day === otherDay)
  if (!from || from.id === to.id) return null
  return { from, to, change: changeBetween(metric, from.value, to.value, goal) }
}

// ---- Periodo de la gráfica ----

export type ChartPeriod = '4w' | '3m' | 'all'
export const PERIOD_OPTIONS: ReadonlyArray<{ value: ChartPeriod; label: string }> = [
  { value: '4w', label: '4 semanas' },
  { value: '3m', label: '3 meses' },
  { value: 'all', label: 'Todo' },
]
const PERIOD_DAYS: Record<ChartPeriod, number | null> = { '4w': 28, '3m': 91, all: null }

// El primer día que enseña la gráfica; null = desde el principio.
export function periodStart(period: ChartPeriod, today: string): string | null {
  const days = PERIOD_DAYS[period]
  return days === null ? null : addDays(today, -days)
}

// ---- Recomposición ----

const RECOMPOSITION_REVISIONS = 3

// Cintura que baja ≥ 2 cm o % graso de la Tanita que baja ≥ 2 puntos en las últimas 3 revisiones con ese dato.
export function recompositionSignal(measurements: readonly Measurement[]): Recomposition | null {
  const drop = (id: string, noise: number): number | null => {
    const metric = metricById(id)
    if (!metric) return null
    const last = metricSeries(measurements, metric).slice(-RECOMPOSITION_REVISIONS)
    if (last.length < RECOMPOSITION_REVISIONS) return null
    const fall = last[0].value - last[last.length - 1].value
    return fall >= noise ? fall : null
  }
  const waistDropCm = drop('cintura', NOISE_CM)
  const bodyFatDropPts = drop('grasa', NOISE_PCT_POINTS)
  if (waistDropCm === null && bodyFatDropPts === null) return null
  return { waistDropCm, bodyFatDropPts, revisions: RECOMPOSITION_REVISIONS }
}

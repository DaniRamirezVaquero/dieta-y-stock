import { addDays, daysBetween } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import type { Measurement } from '@/lib/profiles'
import type { TargetPeriod } from '@/lib/targetPeriods'

// Fase 43 A: el peso de tendencia es una media exponencial (EWMA, como The Hacker's Diet) sobre el último pesaje de cada
// día. Con un hueco de k días sin pesar, α = 1 − (1 − α₁)^k: tolera los días sin báscula sin que el hueco pese de más.
export const TREND_ALPHA = 0.1
// El ritmo se mide con la pendiente de la tendencia de los últimos 14 días; con menos de 6 pesajes en ellos, o sin 14 días
// de historia, no es fiable (criterio de diseño, sin evidencia).
export const RATE_WINDOW_DAYS = 14
export const RATE_MIN_WEIGHINS = 6
// Un ritmo con el último pesaje más viejo que esto ya no habla de hoy.
export const RATE_MAX_STALE_DAYS = 3
// Equivalencia kcal ↔ kg de peso: una simplificación (Hall 2008) que vale para el ritmo esperado.
export const KCAL_PER_KG = 7700

export type WeighIn = Pick<Measurement, 'measuredOn' | 'weightKg' | 'source'>

export type DailyWeight = { day: string; weightKg: number; tanita: boolean }
export type TrendPoint = DailyWeight & { trendKg: number }

// Un pesaje por día (el último de la lista si hubiera dos), de más antiguo a más nuevo.
export function dailyWeights(measurements: readonly WeighIn[]): DailyWeight[] {
  const byDay = new Map<string, DailyWeight>()
  for (const item of measurements) {
    byDay.set(item.measuredOn, { day: item.measuredOn, weightKg: item.weightKg, tanita: item.source === 'tanita' })
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day))
}

// La tendencia tras cada pesaje: arranca en el primero y se acerca a cada nuevo con α según los días que pasaron.
export function trendSeries(weights: readonly DailyWeight[]): TrendPoint[] {
  const points: TrendPoint[] = []
  for (const weight of weights) {
    const previous = points[points.length - 1]
    if (!previous) {
      points.push({ ...weight, trendKg: weight.weightKg })
      continue
    }
    const alpha = 1 - (1 - TREND_ALPHA) ** daysBetween(previous.day, weight.day)
    points.push({ ...weight, trendKg: previous.trendKg + alpha * (weight.weightKg - previous.trendKg) })
  }
  return points
}

// La tendencia vigente el día `day`: la del último pesaje que no pasa de ese día. null si aún no había ninguno.
export function trendWeightOn(measurements: readonly WeighIn[], day: string): number | null {
  const upTo = dailyWeights(measurements).filter((weight) => weight.day <= day)
  return trendSeries(upTo).at(-1)?.trendKg ?? null
}

export type ShortReason = { kind: 'stale'; lastDay: string } | { kind: 'history'; days: number } | { kind: 'weighIns' }

export type WeeklyRate =
  | { status: 'ok'; kgPerWeek: number; pctPerWeek: number; trendKg: number; weighIns: number }
  // `weighIns`: los de los últimos 14 días; `trendKg`: la tendencia actual si hay algún pesaje. `reason`: por qué falta el
  // ritmo, para decir qué hacer (último pesaje viejo, poca historia o pocos pesajes).
  | { status: 'short'; weighIns: number; trendKg: number | null; reason: ShortReason }

// Pendiente (mínimos cuadrados) de la tendencia de los últimos 14 días que acaban en `asOf`, en kg y % por semana.
// `windowDays` y `minWeighIns` valen 14 y 6; la propuesta de kcal (fase 43 E) mira 21 días con 9 pesajes.
export function weeklyRate(
  series: readonly TrendPoint[],
  asOf: string,
  windowDays: number = RATE_WINDOW_DAYS,
  minWeighIns: number = RATE_MIN_WEIGHINS,
): WeeklyRate {
  const last = series.at(-1)
  const window = series.filter((point) => daysBetween(point.day, asOf) >= 0 && daysBetween(point.day, asOf) < windowDays)
  const first = series[0]
  const short = (reason: ShortReason): WeeklyRate => ({ status: 'short', weighIns: window.length, trendKg: last?.trendKg ?? null, reason })
  if (last === undefined || first === undefined) return short({ kind: 'weighIns' })
  if (daysBetween(last.day, asOf) > RATE_MAX_STALE_DAYS) return short({ kind: 'stale', lastDay: last.day })
  if (daysBetween(first.day, asOf) < windowDays - 1) return short({ kind: 'history', days: daysBetween(first.day, asOf) + 1 })
  if (window.length < minWeighIns) return short({ kind: 'weighIns' })

  const origin = window[0].day
  const xs = window.map((point) => daysBetween(origin, point.day))
  const ys = window.map((point) => point.trendKg)
  const meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length
  const meanY = ys.reduce((sum, y) => sum + y, 0) / ys.length
  const spread = xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0)
  const slope = spread === 0 ? 0 : xs.reduce((sum, x, index) => sum + (x - meanX) * (ys[index] - meanY), 0) / spread
  const kgPerWeek = slope * 7
  return { status: 'ok', kgPerWeek, pctPerWeek: (kgPerWeek / last.trendKg) * 100, trendKg: last.trendKg, weighIns: window.length }
}

// Lo que el propio objetivo espera: (gasto × ajuste) × 7 / 7700, en kg y % del peso por semana (negativo = baja).
export function expectedRate(tdeeKcal: number, adjustmentPct: number, weightKg: number): { kgPerWeek: number; pctPerWeek: number } {
  const kgPerWeek = ((tdeeKcal * adjustmentPct) / 100 * 7) / KCAL_PER_KG
  return { kgPerWeek, pctPerWeek: (kgPerWeek / weightKg) * 100 }
}

export type TrendLine = { trendKg: number; kgPerWeek: number }

// La línea discreta de «Hoy»: solo con un ritmo fiable.
export function trendLine(measurements: readonly WeighIn[], asOf: string): TrendLine | null {
  const upTo = measurements.filter((item) => item.measuredOn <= asOf)
  const rate = weeklyRate(trendSeries(dailyWeights(upTo)), asOf)
  return rate.status === 'ok' ? { trendKg: rate.trendKg, kgPerWeek: rate.kgPerWeek } : null
}

// ---- Veredicto (fase 43 A) ----

// Por debajo de esto el icono del ritmo va plano.
export const RATE_ICON_THRESHOLD = 0.02

// Los 7 primeros días tras cambiar el objetivo o el ajuste no cuentan: el cuerpo aún pierde agua y glucógeno.
export const SETTLING_DAYS = 7
// Más de esto a la semana es «demasiado rápido» sea cual sea el objetivo (Helms et al. 2014).
export const TOO_FAST_PCT_PER_WEEK = 1
// Mantener: sin banda validada, ±0,15 %/semana.
export const STABLE_PCT_PER_WEEK = 0.15
// Holgura mínima en torno al ritmo esperado, en %/semana.
export const MIN_MARGIN_PCT = 0.1
const MARGIN_RATIO = 0.5

// El último cambio de ajuste de ese día hacia atrás: el inicio de una etapa o el día siguiente a su fin.
// null si no hay ninguno (el perfil no guarda cuándo cambió su ajuste).
export function lastObjectiveChange(periods: readonly TargetPeriod[], userId: string, today: string): string | null {
  const changes = periods
    .filter((period) => period.userId === userId)
    .flatMap((period) => [period.startsOn, period.endsOn ? addDays(period.endsOn, 1) : null])
    .filter((day): day is string => day !== null && day <= today)
  return changes.length === 0 ? null : changes.reduce((best, day) => (day > best ? day : best))
}

// Señal de recomposición (la saca measureStats): cuánto bajan la cintura y el % graso de la Tanita en 3 revisiones.
export type Recomposition = { waistDropCm: number | null; bodyFatDropPts: number | null; revisions: number }

export type VerdictKind = 'noData' | 'noGoal' | 'short' | 'settling' | 'onTrack' | 'stable' | 'slower' | 'faster' | 'tooFast' | 'recomposition'
export type Verdict = {
  kind: VerdictKind
  title: string
  detail: string | null
  // 'warning' solo para «demasiado rápido»; el resto va neutro.
  tone: 'neutral' | 'warning'
}

export type VerdictInput = {
  rate: WeeklyRate
  // Lo que espera el propio objetivo; null sin objetivo calculable.
  expected: { kgPerWeek: number; pctPerWeek: number } | null
  adjustmentPct: number
  changeOn: string | null
  today: string
  recomposition: Recomposition | null
  // Falso cuando lo lee otra persona (la pareja, el admin o el nutricionista): se habla en tercera persona.
  own?: boolean
}

function shortDetail(rate: Extract<WeeklyRate, { status: 'short' }>, own: boolean): string {
  const { reason } = rate
  if (reason.kind === 'stale') {
    const last = `${Number(reason.lastDay.slice(8))}/${Number(reason.lastDay.slice(5, 7))}`
    return own ? `Tu último pesaje es del ${last}. Pésate hoy para ver el ritmo.` : `Su último pesaje es del ${last}. Con uno reciente se verá el ritmo.`
  }
  if (reason.kind === 'history') {
    return `${own ? 'Llevas' : 'Lleva'} ${reason.days} ${reason.days === 1 ? 'día' : 'días'} desde el primer pesaje; el ritmo sale a partir de ${RATE_WINDOW_DAYS}.`
  }
  return `${rate.weighIns} de ${RATE_MIN_WEIGHINS} pesajes en ${RATE_WINDOW_DAYS} días. ${own ? 'Pésate' : 'Conviene pesarse'} cada mañana en las mismas condiciones.`
}

const pct = (value: number) => `${formatSigned(value, 2)} %/sem`
const kg = (value: number) => `${formatSigned(value, 2)} kg/sem`

export function rateText(rate: { kgPerWeek: number; pctPerWeek: number }): string {
  return `${kg(rate.kgPerWeek)} · ${pct(rate.pctPerWeek)}`
}

export function recompositionDetail(signal: Recomposition): string {
  const parts: string[] = []
  if (signal.waistDropCm !== null) parts.push(`Cintura ${formatSigned(-signal.waistDropCm, 1)} cm`)
  if (signal.bodyFatDropPts !== null) parts.push(`% graso ${formatSigned(-signal.bodyFatDropPts, 1)} pt`)
  return `${parts.join(' y ')} en ${signal.revisions} revisiones.`
}

function recompositionTitle(signal: Recomposition): string {
  const what = signal.waistDropCm !== null && signal.bodyFatDropPts !== null ? 'la cintura y el % graso sí' : signal.waistDropCm !== null ? 'la cintura sí' : 'el % graso sí'
  return `El peso apenas baja, pero ${what}: posible recomposición`
}

export function progressVerdict(input: VerdictInput): Verdict {
  const { rate, expected, adjustmentPct, changeOn, today, recomposition, own = true } = input
  const your = own ? 'tu' : 'su'
  const Your = own ? 'Tu' : 'Su'
  if (rate.trendKg === null) {
    return { kind: 'noData', title: 'Aún no hay pesajes', detail: own ? 'Apunta tu peso de hoy para empezar.' : 'Con el primer peso apuntado se empieza.', tone: 'neutral' }
  }
  if (rate.status === 'short') {
    return {
      kind: 'short',
      // Con meses de historial pero sin pesajes recientes, «aún faltan datos» sonaba a que no había ninguno.
      title: rate.reason.kind === 'history' ? 'Aún faltan datos para ver el ritmo' : 'Faltan pesajes recientes para ver el ritmo',
      detail: shortDetail(rate, own),
      tone: 'neutral',
    }
  }
  if (changeOn !== null && daysBetween(changeOn, today) < SETTLING_DAYS) {
    const back = addDays(changeOn, SETTLING_DAYS)
    return {
      kind: 'settling',
      title: 'Recién cambiado el objetivo',
      detail: `Los ${SETTLING_DAYS} primeros días no cuentan: el veredicto vuelve el ${Number(back.slice(8))}/${Number(back.slice(5, 7))}.`,
      tone: 'neutral',
    }
  }
  const actual = rate.pctPerWeek
  if (actual < -TOO_FAST_PCT_PER_WEEK) {
    return {
      kind: 'tooFast',
      title: 'Va más rápido de lo previsto',
      detail: `${pct(actual)}. Perder más de un 1 % a la semana se lleva músculo. ${own ? 'Coméntalo con tu nutricionista y revisa que estés apuntando todo lo que comes.' : 'Conviene comentarlo con el nutricionista y revisar que se apunte todo lo que come.'}`,
      tone: 'warning',
    }
  }
  if (expected === null) {
    return { kind: 'noGoal', title: own ? 'Rellena tu perfil para comparar con tu objetivo' : 'Falta el perfil para comparar con su objetivo', detail: `${Your} ritmo: ${rateText(rate)}.`, tone: 'neutral' }
  }
  // Sin ajuste se mantiene: manda la banda de ±0,15 %/semana.
  const goal = adjustmentPct === 0 || expected.pctPerWeek === 0 ? null : expected
  const expectedPct = goal?.pctPerWeek ?? 0
  const margin = goal ? Math.max(Math.abs(expectedPct) * MARGIN_RATIO, MIN_MARGIN_PCT) : STABLE_PCT_PER_WEEK
  const gap = actual - expectedPct
  const within = Math.abs(gap) <= margin
  // Va más lento: se queda corto en la dirección del objetivo (o va al revés).
  const lagging = goal !== null && !within && gap * expectedPct < 0
  const flat = Math.abs(actual) <= STABLE_PCT_PER_WEEK
  // La recomposición solo explica un peso quieto o lento, nunca uno que ya va bien o se pasa.
  if (recomposition && (flat || lagging) && !(goal && within)) {
    return { kind: 'recomposition', title: recompositionTitle(recomposition), detail: recompositionDetail(recomposition), tone: 'neutral' }
  }
  const going = actual > 0 ? 'subiendo' : 'bajando'
  if (!goal) {
    if (within) return { kind: 'stable', title: 'Estable', detail: `${pct(actual)}. ${Your} objetivo es mantener el peso.`, tone: 'neutral' }
    return { kind: 'faster', title: own ? `Estás ${going}, y tu objetivo es mantenerte` : `Está ${going}, y su objetivo es mantenerse`, detail: `${pct(actual)}.`, tone: 'neutral' }
  }
  const expectedLine = `${Your} objetivo (${formatSigned(adjustmentPct, 0)} %) espera unos ${kg(goal.kgPerWeek)}.`
  if (within) return { kind: 'onTrack', title: `${own ? 'Vas' : 'Va'} al ritmo de ${your} objetivo`, detail: expectedLine, tone: 'neutral' }
  // Ir en sentido contrario no es «ir lento»: se dice hacia dónde va y hacia dónde quería ir.
  const opposite = actual * expectedPct < 0 && !flat
  return {
    kind: lagging ? 'slower' : 'faster',
    title: opposite
      ? `${own ? 'Estás' : 'Está'} ${going}, y ${your} objetivo es ${expectedPct < 0 ? 'bajar' : 'subir'}`
      : lagging ? 'Va más lento de lo previsto' : 'Va más rápido de lo previsto',
    detail: expectedLine,
    tone: 'neutral',
  }
}

// La tendencia de hoy a una cifra: «77,8 kg».
export const trendKgText = (value: number): string => `${formatDecimal(value, 1)} kg`

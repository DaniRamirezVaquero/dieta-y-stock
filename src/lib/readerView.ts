import { offExtras } from '@/lib/planMargin'
import { addDays, daysBetween, formatDayRecent, isoWeekday } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { MEAL_LABEL, MEAL_ORDER, mealWithArticle, type MealType, type RotationWeek, type Weekday } from '@/lib/dietLabels'
import { NOISE_CM, NOISE_PCT_POINTS } from '@/lib/measureStats'
import { addMacros, scaleMacros, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import type { Pose } from '@/lib/progressPhotos'
import type { ReaderDay, ReaderDiet, ReaderMeal, ReaderMealState, ReaderMeasurement, ReaderPeriod, ReaderPhoto, ReaderReport, ReaderTarget } from '@/lib/readerReport'
import { dailyWeights, trendSeries, type TrendPoint } from '@/lib/weightTrend'

// Fase 59: de los datos del informe a lo que se lee en la vista del nutricionista. Todo puro; las pantallas (móvil,
// tablet y escritorio) solo lo pintan. Los titulares son reglas fijas sobre las cifras: nada de texto generado.

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const r1 = (value: number) => Math.round(value * 10) / 10

// ---- Medidas ----

export type BodyMetricId = 'weight' | 'fatKg' | 'muscle' | 'fatPct' | 'waist' | 'hip'
export type BodyMetric = {
  id: BodyMetricId
  label: string
  unit: 'kg' | '%' | 'cm'
  // Los puntos de % se dicen «pt».
  changeUnit: 'kg' | 'pt' | 'cm'
  // Un cambio menor está dentro del error de la medida: va con «≈».
  noise: number | null
}
export const BODY_METRICS: readonly BodyMetric[] = [
  { id: 'weight', label: 'Peso', unit: 'kg', changeUnit: 'kg', noise: null },
  { id: 'fatKg', label: 'Grasa', unit: 'kg', changeUnit: 'kg', noise: null },
  { id: 'muscle', label: 'Músculo', unit: 'kg', changeUnit: 'kg', noise: null },
  { id: 'fatPct', label: '% graso', unit: '%', changeUnit: 'pt', noise: NOISE_PCT_POINTS },
  { id: 'waist', label: 'Cintura', unit: 'cm', changeUnit: 'cm', noise: NOISE_CM },
  { id: 'hip', label: 'Cadera', unit: 'cm', changeUnit: 'cm', noise: NOISE_CM },
]

export function metricValue(item: ReaderMeasurement, id: BodyMetricId): number | null {
  switch (id) {
    case 'weight':
      return item.weightKg
    case 'fatKg':
      return item.bodyFatPct === null ? null : (item.weightKg * item.bodyFatPct) / 100
    case 'muscle':
      return item.muscleMassKg
    case 'fatPct':
      return item.bodyFatPct
    case 'waist':
      return item.waistCm
    default:
      return item.hipCm
  }
}

const isBody = (item: ReaderMeasurement) => item.visit || item.bodyFatPct !== null || item.waistCm !== null || item.hipCm !== null

// Las medidas completas, sin mezclar aparatos: si hay alguna de la Tanita, la grasa de las básculas de casa no cuenta.
export function bodySeries(measurements: readonly ReaderMeasurement[]): ReaderMeasurement[] {
  const full = measurements.filter((item) => item.source !== 'health_connect' && isBody(item))
  if (!full.some((item) => item.source === 'tanita')) return full
  return full.filter((item) => item.source === 'tanita' || item.visit || item.waistCm !== null || item.hipCm !== null).map((item) => (item.source === 'tanita' ? item : { ...item, bodyFatPct: null, muscleMassKg: null }))
}

export type MetricChange = {
  metric: BodyMetric
  from: number
  to: number
  // De las cifras ya redondeadas: 17,9 → 17,2 es siempre −0,7.
  delta: number
  withinNoise: boolean
  // «−0,7» o «≈ −0,9».
  text: string
}

export function metricChange(metric: BodyMetric, from: number, to: number): MetricChange {
  const delta = r1(r1(to) - r1(from))
  const withinNoise = metric.noise !== null && delta !== 0 && Math.abs(delta) < metric.noise
  return { metric, from, to, delta, withinNoise, text: `${withinNoise ? '≈ ' : ''}${formatSigned(delta, 1)}` }
}

export const changeOf = (changes: readonly MetricChange[], id: BodyMetricId): MetricChange | null => changes.find((item) => item.metric.id === id) ?? null

function changesBetween(from: ReaderMeasurement, to: ReaderMeasurement): MetricChange[] {
  return BODY_METRICS.flatMap((metric) => {
    const a = metricValue(from, metric.id)
    const b = metricValue(to, metric.id)
    return a === null || b === null ? [] : [metricChange(metric, a, b)]
  })
}

export const weightTrend = (measurements: readonly ReaderMeasurement[]): TrendPoint[] =>
  trendSeries(dailyWeights(measurements.map((item) => ({ measuredOn: item.day, weightKg: item.weightKg, source: item.source }))))

const trendOn = (trend: readonly TrendPoint[], day: string): number | null => trend.filter((point) => point.day <= day).at(-1)?.trendKg ?? null

export type BodyChange = {
  fromDay: string
  toDay: string
  // De qué salen: dos medidas completas o, si aún no hay otra, la tendencia de los pesajes (solo el peso).
  source: 'measurements' | 'trend'
  changes: MetricChange[]
  // Entre qué fechas y con qué se midió, para leerlo junto a la cifra: «Tanita · 12 dic → 26 dic (14 días)».
  basis: string
}

// Una medida se hace el día de la visita o un par de días después de empezar la dieta.
const NEAR_DAYS = 2
// Hasta cuántos días antes del periodo vale una medida como su punto de partida.
const START_LEAD_DAYS = 14

const dayMonth = (iso: string): string => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3)}`
const basisText = (scale: string, from: string, to: string): string => {
  const days = daysBetween(from, to)
  return `${scale} · ${dayMonth(from)} → ${dayMonth(to)} (${days} ${days === 1 ? 'día' : 'días'})`
}

// Qué ha cambiado en su cuerpo desde el inicio del periodo.
export function bodyChange(report: ReaderReport): BodyChange | null {
  const { period, measurements } = report
  if (!period) return null
  // En una dieta que ya terminó no cuenta lo que vino después, salvo la medida de justo al acabar.
  const until = period.ended ? addDays(period.to, NEAR_DAYS) : report.today
  const series = bodySeries(measurements).filter((item) => item.day <= until)
  const before = series.filter((item) => item.day <= period.from && item.day >= addDays(period.from, -START_LEAD_DAYS)).at(-1)
  const start = before ?? series.find((item) => item.day > period.from)
  const end = start && series.filter((item) => item.day > start.day && item.day > period.from).at(-1)
  if (start && end) {
    // La grasa y el músculo solo se comparan entre medidas de la Tanita (bodySeries), así que ella da nombre.
    const scale = end.source === 'tanita' && start.source === 'tanita' ? 'Tanita' : 'Medidas'
    return { fromDay: start.day, toDay: end.day, source: 'measurements', changes: changesBetween(start, end), basis: basisText(scale, start.day, end.day) }
  }
  const trend = weightTrend(measurements).filter((point) => !period.ended || point.day <= period.to)
  const first = trendOn(trend, period.from) ?? trend.find((point) => point.day > period.from)?.trendKg
  const last = trend.at(-1)
  if (first === undefined || !last || last.day <= period.from) return null
  return { fromDay: period.from, toDay: last.day, source: 'trend', changes: [metricChange(BODY_METRICS[0], first, last.trendKg)], basis: basisText('Tendencia del peso', period.from, last.day) }
}

// ---- Días ----

export type OffPlanState = 'changed' | 'out' | 'skipped' | 'extra' | 'free'
export type MarkState = ReaderMealState | 'extra'
export const STATE_LABEL: Record<MarkState, string> = {
  plan: 'Según el plan',
  changed: 'Cambiada',
  out: 'Fuera',
  skipped: 'Saltada',
  extra: 'Extra',
  free: 'Libre',
  unrecorded: 'Sin registrar',
  none: 'Sin plan',
}
// Comidas que cuentan para «X de Y según el plan»: las libres y las que no se apuntaron no dicen nada del plan.
const isCounted = (meal: ReaderMeal) => meal.state === 'plan' || meal.state === 'changed' || meal.state === 'out' || meal.state === 'skipped'

export const isWeekend = (date: string): boolean => isoWeekday(date) >= 6

export type PlanCount = { onPlan: number; meals: number }
export const planCount = (meals: readonly ReaderMeal[]): PlanCount => {
  const counted = meals.filter(isCounted)
  return { onPlan: counted.filter((meal) => meal.state === 'plan').length, meals: counted.length }
}
export const planPct = ({ onPlan, meals }: PlanCount): number | null => (meals === 0 ? null : Math.round((onPlan / meals) * 100))

export type DayGroup = PlanCount & {
  days: number
  // Días con todo apuntado: los únicos que entran en las medias.
  completeDays: number
  average: Macros | null
  extras: number
}

export function groupDays(days: readonly ReaderDay[]): DayGroup {
  const complete = days.filter((day) => day.complete && day.eaten !== null)
  const total = complete.reduce((sum, day) => addMacros(sum, day.eaten as Macros), ZERO_MACROS)
  return {
    ...planCount(days.flatMap((day) => day.meals)),
    days: days.length,
    completeDays: complete.length,
    average: complete.length === 0 ? null : scaleMacros(total, 1 / complete.length),
    extras: days.reduce((sum, day) => sum + day.extras.length, 0),
  }
}

// El objetivo del periodo: la media de los de sus días (cambia un poco cada día) o, sin días, el de hoy.
export function periodTarget(report: Pick<ReaderReport, 'days' | 'target'>): ReaderTarget | null {
  const targets = report.days.flatMap((day) => (day.target ? [day.target] : []))
  if (targets.length === 0) return report.target
  const mean = (key: keyof ReaderTarget) => targets.reduce((sum, target) => sum + target[key], 0) / targets.length
  return { kcal: mean('kcal'), protein: mean('protein'), carbs: mean('carbs'), fat: mean('fat'), proteinMin: mean('proteinMin') }
}

export type MealRow = { meal: MealType; label: string; all: PlanCount; weekdays: PlanCount; weekend: PlanCount }

export type DaysSummary = { all: DayGroup; weekdays: DayGroup; weekend: DayGroup; target: ReaderTarget | null; meals: MealRow[] }

export function daysSummary(report: Pick<ReaderReport, 'days' | 'target'>): DaysSummary {
  const { days } = report
  const weekdays = days.filter((day) => !isWeekend(day.date))
  const weekend = days.filter((day) => isWeekend(day.date))
  const mealsOf = (list: readonly ReaderDay[], meal: MealType) => planCount(list.flatMap((day) => day.meals.filter((item) => item.meal === meal)))
  return {
    all: groupDays(days),
    weekdays: groupDays(weekdays),
    weekend: groupDays(weekend),
    target: periodTarget(report),
    // Solo las comidas que su dieta tiene.
    meals: MEAL_ORDER.filter((meal) => days.some((day) => day.meals.some((item) => item.meal === meal))).map((meal) => ({
      meal,
      label: MEAL_LABEL[meal],
      all: mealsOf(days, meal),
      weekdays: mealsOf(weekdays, meal),
      weekend: mealsOf(weekend, meal),
    })),
  }
}

// kcal sobre o bajo el objetivo de ese día; null si no se puede decir (falta algo por apuntar o no hay objetivo).
export const kcalGap = (day: ReaderDay): number | null => (day.complete && day.eaten && day.target ? Math.round(day.eaten.kcal - day.target.kcal) : null)
export const lowProtein = (day: ReaderDay): boolean => day.complete && day.eaten !== null && day.target !== null && Math.round(day.eaten.protein) < Math.round(day.target.proteinMin)

// Las comidas de un día que no se apuntaron: «Falta la cena por registrar».
export function missingText(day: ReaderDay): string | null {
  const missing = day.meals.filter((meal) => meal.state === 'unrecorded')
  if (missing.length === 0) return null
  return missing.length === 1 ? `Falta ${mealWithArticle(missing[0].meal)} por registrar` : `Faltan ${missing.length} comidas por registrar`
}

export type OffPlanItem = {
  key: string
  date: string
  state: OffPlanState
  name: string
  // «cena», «extra, 18:30».
  where: string
  kcal: number | null
  approx: boolean
}

const mealName = (meal: ReaderMeal): string => meal.eaten ?? (meal.state === 'skipped' ? (meal.planned ?? 'No comió nada') : meal.state === 'free' ? `${MEAL_LABEL[meal.meal]} libre` : 'No se sabe qué comió')

// Todo lo que no fue según la dieta, de más a menos kcal. Las libres van al final: son de la dieta. Lo saltado no suma
// kcal y se cuenta aparte.
export function offPlanItems(days: readonly ReaderDay[]): OffPlanItem[] {
  const items = days.flatMap((day): OffPlanItem[] => [
    ...day.meals.flatMap((meal): OffPlanItem[] =>
      meal.state === 'changed' || meal.state === 'out' || meal.state === 'free'
        ? [{ key: `${day.date}-${meal.meal}`, date: day.date, state: meal.state, name: mealName(meal), where: MEAL_LABEL[meal.meal].toLowerCase(), kcal: meal.macros?.kcal ?? null, approx: meal.approx }]
        : [],
    ),
    ...offExtras(day.extras).map((extra, index): OffPlanItem => ({ key: `${day.date}-extra-${index}`, date: day.date, state: 'extra', name: extra.name, where: `extra, ${extra.time}`, kcal: extra.macros?.kcal ?? null, approx: extra.approx })),
  ])
  const rank = (item: OffPlanItem) => (item.state === 'free' ? 1 : 0)
  return items.sort((a, b) => rank(a) - rank(b) || (b.kcal ?? -1) - (a.kcal ?? -1))
}

const OFF_PLAN_WORDS: ReadonlyArray<{ state: OffPlanState; one: string; many: string }> = [
  { state: 'changed', one: 'cambiada', many: 'cambiadas' },
  { state: 'out', one: 'fuera', many: 'fuera' },
  { state: 'extra', one: 'extra', many: 'extras' },
  { state: 'free', one: 'libre', many: 'libres' },
]
const joinWords = (parts: string[]): string => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : (parts[0] ?? ''))

// «5 cambiadas, 4 fuera, 3 extras y 2 libres».
export const offPlanCountText = (items: readonly OffPlanItem[]): string =>
  joinWords(
    OFF_PLAN_WORDS.flatMap(({ state, one, many }) => {
      const count = items.filter((item) => item.state === state).length
      return count === 0 ? [] : [plural(count, one, many)]
    }),
  )

// ---- Titulares ----

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const longDate = (iso: string): string => `${Number(iso.slice(8, 10))} de ${MONTHS[Number(iso.slice(5, 7)) - 1]}`
const monthOf = (iso: string): string => MONTHS[Number(iso.slice(5, 7)) - 1]

export const periodLength = (report: ReaderReport): number => (report.period ? Math.max(0, daysBetween(report.period.from, report.period.to) + 1) : 0)

// «Desde la última visita: del 10 de diciembre a hoy, 14 días».
export function periodText(report: ReaderReport): string | null {
  const { period } = report
  if (!period) return null
  return `${sinceText(period)}: ${rangeText(period)}, ${plural(periodLength(report), 'día', 'días')}`
}

export const sinceText = (period: ReaderPeriod): string => (period.ended ? 'Dieta anterior' : period.since === 'visit' ? 'Desde la última visita' : 'Desde que empezó la dieta')
export const rangeText = (period: ReaderPeriod): string => `del ${longDate(period.from)} ${period.ended ? `al ${longDate(period.to)}` : 'a hoy'}`

// Sin visitas marcadas, por qué cuenta desde la dieta y cómo cambiarlo.
export const noVisitText = (report: ReaderReport): string | null =>
  report.period?.since === 'diet' && !report.period.ended && !report.visitFrom
    ? `Aún no hay ninguna visita marcada. Cuando ${report.person.name} marque una al apuntar sus medidas, contará desde ese día.`
    : null

export type ScopeOption = { value: string; label: string }
export const DEFAULT_SCOPE = ''

// Qué periodo se puede ver en detalle: desde la última visita (si hay) y cada dieta, de la vigente a la más antigua.
export function scopeOptions(report: ReaderReport): ScopeOption[] {
  const diets = report.diets.toReversed().map((diet): ScopeOption => ({
    // Sin visita, la dieta vigente ya es el periodo por defecto.
    value: diet.to === null && !report.visitFrom ? DEFAULT_SCOPE : diet.id,
    label: diet.to === null ? `Dieta actual, desde el ${formatDayRecent(diet.from, report.today)}` : `Dieta del ${formatDayRecent(diet.from, report.today)} al ${formatDayRecent(diet.to, report.today)}`,
  }))
  return report.visitFrom ? [{ value: DEFAULT_SCOPE, label: 'Desde la última visita' }, ...diets] : diets
}

export function selectedScope(report: ReaderReport): string {
  const chosen = report.diets.find((diet) => diet.id === report.dietId)
  return !chosen || (chosen.to === null && !report.visitFrom) ? DEFAULT_SCOPE : chosen.id
}

// Solo si el detalle no llega a todo el periodo.
export const detailLimitText = (report: ReaderReport): string | null =>
  report.period && report.period.detailFrom > report.period.from ? `Comidas de los ${report.period.ended ? `${report.days.length} últimos días de la dieta` : `últimos ${report.days.length} días`}, desde el ${longDate(report.period.detailFrom)}` : null

const kgAbs = (value: number) => formatDecimal(Math.abs(value), 1)

// «Ha bajado 0,8 kg, 0,7 de ellos de grasa.»
export function bodyHeadline(change: BodyChange | null): string | null {
  const weight = change && changeOf(change.changes, 'weight')
  if (!change || !weight) return null
  if (weight.delta === 0) return 'Su peso no ha cambiado.'
  const fat = changeOf(change.changes, 'fatKg')
  const lead = `Ha ${weight.delta < 0 ? 'bajado' : 'subido'} ${kgAbs(weight.delta)} kg`
  // Solo se reparte si la grasa va en la misma dirección y no pasa del total.
  const share = fat && fat.delta !== 0 && Math.sign(fat.delta) === Math.sign(weight.delta) && Math.abs(fat.delta) <= Math.abs(weight.delta)
  return share ? `${lead}, ${kgAbs(fat.delta)} de ellos de grasa.` : `${lead}.`
}

// A partir de cuántos puntos se dice que entre semana y el fin de semana son distintos.
const PLAN_GAP_POINTS = 15

export function planHeadline(summary: DaysSummary): string | null {
  if (summary.all.meals === 0) return null
  const week = planPct(summary.weekdays)
  const weekend = planPct(summary.weekend)
  if (week !== null && weekend !== null) {
    if (week - weekend >= PLAN_GAP_POINTS) return 'Se sale del plan sobre todo en fin de semana.'
    if (weekend - week >= PLAN_GAP_POINTS) return 'Se sale del plan sobre todo entre semana.'
  }
  return followedText(summary.all)
}

export const followedText = ({ onPlan, meals }: PlanCount): string => `Ha seguido el plan en ${onPlan} de ${plural(meals, 'comida', 'comidas')}.`

const offCount = ({ onPlan, meals }: PlanCount) => meals - onPlan

// La comida que más se sale del plan; null si ninguna destaca (menos de 2 veces, o empate).
export function weakestMeal(rows: readonly MealRow[]): MealRow | null {
  const sorted = [...rows].sort((a, b) => offCount(b.all) - offCount(a.all))
  const first = sorted[0]
  if (!first || offCount(first.all) < 2 || (sorted[1] && offCount(sorted[1].all) === offCount(first.all))) return null
  return first
}

// «El desayuno no falla; la merienda es la que más cambia.»
export function mealsHeadline(summary: DaysSummary): string | null {
  const weakest = weakestMeal(summary.meals)
  const solid = summary.meals.filter((row) => row.all.meals > 0 && offCount(row.all) === 0)
  if (summary.all.meals > 0 && solid.length === summary.meals.length) return 'No se ha salido en ninguna comida.'
  const change = weakest && `${mealWithArticle(weakest.meal)} es ${mealWithArticle(weakest.meal).startsWith('la') ? 'la' : 'el'} que más cambia`
  const steady = solid.length === 1 && `${mealWithArticle(solid[0].meal)} no falla`
  const parts = [steady, change].filter((part): part is string => Boolean(part))
  return parts.length === 0 ? null : `${cap(parts.join('; '))}.`
}

// «El fin de semana suma 273 kcal al día y resta 30 g de proteína»; null si falta un lado o la diferencia es mínima.
const SAME_KCAL = 50
const SAME_PROTEIN = 5
export function weekendHeadline(summary: DaysSummary): string | null {
  const week = summary.weekdays.average
  const weekend = summary.weekend.average
  if (!week || !weekend) return null
  const kcal = Math.round(weekend.kcal) - Math.round(week.kcal)
  const protein = Math.round(weekend.protein) - Math.round(week.protein)
  const verb = (value: number) => (value > 0 ? 'suma' : 'resta')
  const parts = [
    ...(Math.abs(kcal) >= SAME_KCAL ? [{ verb: verb(kcal), text: `${formatDecimal(Math.abs(kcal), 0)} kcal al día` }] : []),
    ...(Math.abs(protein) >= SAME_PROTEIN ? [{ verb: verb(protein), text: `${Math.abs(protein)} g de proteína` }] : []),
  ]
  if (parts.length === 0) return 'Come casi igual entre semana que en fin de semana'
  if (parts.length === 2 && parts[0].verb === parts[1].verb) return `El fin de semana ${parts[0].verb} ${parts[0].text} y ${parts[1].text}`
  return `El fin de semana ${parts.map((part) => `${part.verb} ${part.text}`).join(' y ')}`
}

const PACE_TEXT = {
  onTrack: 'Va al ritmo de su objetivo',
  slower: 'Va más lento de lo que espera su objetivo',
  faster: 'Va más rápido de lo que espera su objetivo',
  tooFast: 'Pierde más de un 1 % de su peso por semana',
  stable: 'Mantiene el peso, como busca su objetivo',
  recomposition: 'El peso apenas baja, pero pierde grasa o cintura',
  settling: 'El objetivo acaba de cambiar: es pronto para juzgar el ritmo',
} as const

export function paceText(report: ReaderReport): string {
  const { pace } = report
  if (!pace) return 'Aún faltan pesajes para saber a qué ritmo va.'
  const now = `${formatSigned(pace.kgPerWeek, 2)} kg por semana`
  const lead = PACE_TEXT[pace.verdict as keyof typeof PACE_TEXT]
  if (!lead) return `Ahora va a ${now}.`
  const expected = pace.expectedKgPerWeek !== null && pace.verdict !== 'stable' ? `; se esperan ${formatSigned(pace.expectedKgPerWeek, 2)}` : ''
  return `${lead}: ${now} ahora${expected}.`
}

// ---- Evolución ----

// Cuántas columnas (visitas) caben en la tabla.
export const EVOLUTION_COLUMNS = 7
export type DietBlock = { diet: ReaderDiet; from: string; to: string; deltaKg: number | null; pct: number | null }
export type Evolution = {
  from: string
  to: string
  // Las columnas de la tabla: las visitas marcadas o, si aún hay menos de dos, las medidas completas.
  columns: ReaderMeasurement[]
  // La primera de todo el historial, aunque ya no quepa en la tabla: de ella salen «Desde …» y la columna «Cambio».
  first: ReaderMeasurement | null
  columnKind: 'visits' | 'measurements'
  // Solo las que tienen algún valor.
  metrics: BodyMetric[]
  weights: Array<{ day: string; value: number }>
  trend: TrendPoint[]
  blocks: DietBlock[]
}

export function evolution(report: ReaderReport): Evolution | null {
  const { measurements, today } = report
  if (measurements.length === 0) return null
  const body = bodySeries(measurements)
  const visits = body.filter((item) => item.visit)
  const columnKind = visits.length >= 2 ? 'visits' : 'measurements'
  const series = columnKind === 'visits' ? visits : body
  const columns = series.slice(-EVOLUTION_COLUMNS)
  const trend = weightTrend(measurements)
  return {
    from: [measurements[0].day, report.diets[0]?.from ?? measurements[0].day].reduce((a, b) => (a < b ? a : b)),
    to: today,
    columns,
    first: series[0] ?? null,
    columnKind,
    metrics: BODY_METRICS.filter((metric) => metric.id === 'weight' || columns.some((item) => metricValue(item, metric.id) !== null)),
    weights: measurements.map((item) => ({ day: item.day, value: item.weightKg })),
    trend,
    blocks: report.diets.map((diet) => {
      const to = diet.to ?? today
      const a = trendOn(trend, diet.from) ?? trend.find((point) => point.day <= to)?.trendKg ?? null
      const b = trend.some((point) => point.day > diet.from && point.day <= to) ? trendOn(trend, to) : null
      return { diet, from: diet.from, to, deltaKg: a === null || b === null ? null : r1(r1(b) - r1(a)), pct: planPct({ onPlan: diet.onPlan, meals: diet.meals }) }
    }),
  }
}

// La serie de una medida para la gráfica (sin el peso, que lleva todos los pesajes y su tendencia).
export const columnSeries = (evo: Evolution, id: BodyMetricId): Array<{ day: string; value: number }> =>
  evo.columns.flatMap((item) => {
    const value = metricValue(item, id)
    return value === null ? [] : [{ day: item.day, value }]
  })

export type SpanChange = { from: string; to: string; changes: MetricChange[] }

// Qué cambió entre dos días (una dieta, o todo): la medida completa más cercana a cada extremo.
export function spanChange(report: ReaderReport, from: string, to: string): SpanChange | null {
  const series = bodySeries(report.measurements)
  const near = (day: string) => series.filter((item) => item.day <= addDays(day, NEAR_DAYS) && item.day >= addDays(day, -START_LEAD_DAYS)).at(-1)
  const start = near(from) ?? series.find((item) => item.day > from && item.day < to)
  const end = near(to)
  if (!start || !end || end.day <= start.day) return null
  return { from: start.day, to: end.day, changes: changesBetween(start, end) }
}

export function totalChange(evo: Evolution): SpanChange | null {
  const first = evo.first
  const last = evo.columns.at(-1)
  return first && last && last.day > first.day ? { from: first.day, to: last.day, changes: changesBetween(first, last) } : null
}

// «Desde octubre ha perdido 4,1 kg: 3,6 de grasa y 0,5 de músculo.»
export function evolutionHeadline(evo: Evolution | null): string {
  const total = evo && totalChange(evo)
  const weight = total && changeOf(total.changes, 'weight')
  if (!total || !weight) return 'Aún no hay dos medidas para comparar.'
  const since = `Desde ${monthOf(total.from)}`
  if (weight.delta === 0) return `${since} su peso no ha cambiado.`
  const lead = `${since} ha ${weight.delta < 0 ? 'perdido' : 'ganado'} ${kgAbs(weight.delta)} kg`
  const parts = (['fatKg', 'muscle'] as const).flatMap((id) => {
    const change = changeOf(total.changes, id)
    return change && change.delta !== 0 && Math.sign(change.delta) === Math.sign(weight.delta) ? [`${kgAbs(change.delta)} de ${id === 'fatKg' ? 'grasa' : 'músculo'}`] : []
  })
  return parts.length === 0 ? `${lead}.` : `${lead}: ${joinWords(parts)}.`
}

// ---- Dieta ----

export type MealCard = {
  meal: MealType
  label: string
  count: PlanCount
  // Lo que comió de la dieta y cuántas veces, de más a menos.
  options: Array<{ name: string; times: number }>
  // «En su lugar»: lo que comió otras veces.
  instead: string[]
  skipped: number
}
export type DietCell = {
  week: RotationWeek
  weekday: Weekday
  planned: string | null
  free: boolean
  isToday: boolean
  // El día del periodo en que tocó, si lo hay, y qué pasó.
  date: string | null
  state: ReaderMealState | null
  eaten: string | null
  // Issue 244: lo que cambia en su plato.
  note?: string
}
export type DietView = {
  // Comidas iguales todos los días: una tarjeta por comida.
  cards: MealCard[]
  // Comidas con menú por días: una fila por semana y comida.
  weeks: Array<{ week: RotationWeek; isCurrent: boolean; rows: Array<{ meal: MealType; label: string; cells: DietCell[] }> }>
}

const WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7]

function mealCard(days: readonly ReaderDay[], meal: MealType): MealCard {
  const items = days.flatMap((day) => day.meals.filter((item) => item.meal === meal))
  const times = new Map<string, number>()
  for (const item of items) if (item.state === 'plan' && item.planned) times.set(item.planned, (times.get(item.planned) ?? 0) + 1)
  return {
    meal,
    label: MEAL_LABEL[meal],
    count: planCount(items),
    options: [...times].map(([name, count]) => ({ name, times: count })).sort((a, b) => b.times - a.times),
    instead: [...new Set(items.filter((item) => item.state === 'changed' || item.state === 'out').map(mealName))],
    skipped: items.filter((item) => item.state === 'skipped').length,
  }
}

export function dietView(report: ReaderReport): DietView | null {
  const { menu, today } = report
  if (!menu) return null
  const days = report.days.filter((day) => day.dietId === menu.dietId)
  const byDay = MEAL_ORDER.filter((meal) => menu.meals.some((item) => item.meal === meal))
  const daily = MEAL_ORDER.filter((meal) => !byDay.includes(meal) && days.some((day) => day.meals.some((item) => item.meal === meal)))
  const cell = (week: RotationWeek, weekday: Weekday, meal: MealType): DietCell => {
    const slot = menu.meals.find((item) => item.week === week && item.weekday === weekday && item.meal === meal)
    const day = days.filter((item) => item.week === week && isoWeekday(item.date) === weekday && item.meals.some((entry) => entry.meal === meal)).at(-1)
    const done = day?.meals.find((entry) => entry.meal === meal)
    return {
      week,
      weekday,
      planned: done?.planned ?? (slot && slot.options.length > 0 ? slot.options.join(' o ') : null),
      free: slot?.free ?? done?.state === 'free',
      isToday: week === menu.currentWeek && weekday === isoWeekday(today),
      date: day?.date ?? null,
      state: done?.state ?? null,
      eaten: done?.eaten ?? null,
      ...(slot?.note ? { note: slot.note } : {}),
    }
  }
  const weeks = byDay.length === 0 ? [] : Array.from({ length: menu.weeks }, (_, index) => (index + 1) as RotationWeek)
  return {
    cards: daily.map((meal) => mealCard(days, meal)),
    weeks: weeks.map((week) => ({
      week,
      isCurrent: week === menu.currentWeek,
      rows: byDay.map((meal) => ({ meal, label: MEAL_LABEL[meal], cells: WEEKDAYS.map((weekday) => cell(week, weekday, meal)) })),
    })),
  }
}

// «vigente desde el 14 dic» o «del 30 nov al 13 dic».
export const dietDates = (diet: ReaderDiet, today: string): string =>
  diet.to === null ? `vigente desde el ${formatDayRecent(diet.from, today)}` : `del ${formatDayRecent(diet.from, today)} al ${formatDayRecent(diet.to, today)}`

// «La merienda es lo que más cambia por su cuenta: 3 veces comió otra cosa.»
export function dietHeadline(report: ReaderReport): string {
  // Los mismos días que las tarjetas: solo los de la dieta del menú.
  const days = report.menu ? report.days.filter((day) => day.dietId === report.menu?.dietId) : report.days
  const cards = MEAL_ORDER.map((meal) => mealCard(days, meal)).filter((card) => card.count.meals > 0)
  if (cards.length === 0) return 'Aún no hay comidas apuntadas de esta dieta.'
  const changed = (card: MealCard) => days.flatMap((day) => day.meals).filter((meal) => meal.meal === card.meal && meal.state === 'changed').length
  const top = [...cards].sort((a, b) => changed(b) - changed(a))
  if (changed(top[0]) >= 2 && (top.length === 1 || changed(top[0]) > changed(top[1]))) {
    return `${cap(mealWithArticle(top[0].meal))} es lo que más cambia por su cuenta: ${changed(top[0])} veces comió otra cosa.`
  }
  return followedText(planCount(days.flatMap((day) => day.meals)))
}

// El objetivo que rige hoy, en cifras: lo que se ajusta en consulta.
export const targetLine = (target: ReaderTarget | null): string | null =>
  target &&
  `Objetivo actual: ${Math.round(target.kcal).toLocaleString('es-ES')} kcal · P ${Math.round(target.protein)} g · H ${Math.round(target.carbs)} g · G ${Math.round(target.fat)} g`

// Sobre cuántos días salen las medias de cada tramo.
export const averagedText = ({ weekdays, weekend }: Pick<DaysSummary, 'weekdays' | 'weekend'>): string =>
  `Medias de los días con todo apuntado: L a V ${weekdays.completeDays} de ${weekdays.days}, S y D ${weekend.completeDays} de ${weekend.days}.`

// ---- Fotos ----

export type PhotoDay = { day: string; photos: Partial<Record<Pose, string>>; caption: string | null }

// Días con fotos, del más antiguo al más nuevo, con el peso y el % graso de esos días.
export function photoDays(photos: readonly ReaderPhoto[], measurements: readonly ReaderMeasurement[]): PhotoDay[] {
  const days = [...new Set(photos.map((photo) => photo.day))].sort()
  return days.map((day) => {
    const measure = measureNear(measurements, day)
    return {
      day,
      photos: Object.fromEntries(photos.filter((photo) => photo.day === day).map((photo) => [photo.pose, photo.url])),
      caption: measure && [`${formatDecimal(measure.weightKg, 1)} kg`, ...(measure.bodyFatPct === null ? [] : [`${formatDecimal(measure.bodyFatPct, 1)} % graso`])].join(' · '),
    }
  })
}

const PHOTO_NEAR_DAYS = 7
function measureNear(measurements: readonly ReaderMeasurement[], day: string): ReaderMeasurement | null {
  const near = bodySeries(measurements).filter((item) => Math.abs(daysBetween(item.day, day)) <= PHOTO_NEAR_DAYS)
  return near.reduce<ReaderMeasurement | null>((best, item) => (best === null || Math.abs(daysBetween(item.day, day)) < Math.abs(daysBetween(best.day, day)) ? item : best), null)
}

export function photoChanges(measurements: readonly ReaderMeasurement[], a: string, b: string): MetricChange[] {
  const from = measureNear(measurements, a)
  const to = measureNear(measurements, b)
  return a === b || !from || !to || from.day === to.day ? [] : changesBetween(from, to)
}

// «Del 1 oct al 24 dic: −4,1 kg y −5,5 cm de cintura».
export function photoHeadline(measurements: readonly ReaderMeasurement[], a: string, b: string): string {
  if (a === b) return 'Elige dos fechas distintas para comparar'
  const changes = photoChanges(measurements, a, b)
  const weight = changeOf(changes, 'weight')
  const waist = changeOf(changes, 'waist')
  const parts = [...(weight ? [`${formatSigned(weight.delta, 1)} kg`] : []), ...(waist ? [`${formatSigned(waist.delta, 1)} cm de cintura`] : [])]
  return `Del ${formatDayRecent(a, b)} al ${formatDayRecent(b, a)}${parts.length > 0 ? `: ${joinWords(parts)}` : ''}`
}

// ---- Cabecera ----

const GOAL_TEXT = { lose_fat: 'Perder grasa', maintain: 'Mantener', gain_muscle: 'Ganar músculo' } as const

// «38 años · 178 cm» y «Perder grasa, −15 % de su gasto».
export function personFacts(report: ReaderReport): { body: string | null; goal: string | null } {
  const { age, heightCm, goal, goalAdjustmentPct } = report.person
  const body = [...(age === null ? [] : [`${age} años`]), ...(heightCm === null ? [] : [`${formatDecimal(heightCm, 0)} cm`])].join(' · ')
  const adjustment = goalAdjustmentPct ? `, ${formatSigned(goalAdjustmentPct, 0)} % de su gasto` : ''
  return { body: body || null, goal: goal === null ? null : `${GOAL_TEXT[goal]}${adjustment}` }
}

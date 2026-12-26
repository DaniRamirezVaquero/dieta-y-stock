import { addDays, daysBetween, formatDateRange } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { MEAL_LABEL, mealWithArticle, type MealType } from '@/lib/dietLabels'
import type { DayView } from '@/lib/dayView'
import type { ExtraMeal } from '@/lib/extraMeals'
import type { MealConfirmation } from '@/lib/mealLogs'
import { offExtras } from '@/lib/planMargin'
import { completeDaysOf } from '@/lib/proteinWeekData'
import { dayOut } from '@/lib/readerDays'
import type { ReaderDay, ReaderMeal } from '@/lib/readerReport'
import { daysSummary, planCount, planPct, weakestMeal, type DaysSummary } from '@/lib/readerView'
import { REVIEW_EVERY_DAYS } from '@/lib/review'
import type { BodyGoal } from '@/lib/targets'
import type { TrendPoint } from '@/lib/weightTrend'

// Fase 99 (issue 115): «Cómo ha ido». Los cálculos de la revisión guiada, puros: la pantalla solo los pinta. Los estados
// de cada comida y los recuentos «según el plan» son los del informe del nutricionista (readerDays y readerView).
export const BALANCE_DAYS = 28
// Con menos días con comidas apuntadas no se dice ningún patrón.
export const PATTERN_MIN_DAYS = 7
export const SCALE_MIN_WEIGH_INS = 12
export const SCALE_MIN_FULL_DAYS = 14
// Cuántos pesajes hacen falta para dar una media «después de salirte del plan».
export const SCALE_MIN_SAMPLES = 3
const WEEKEND_GAP_POINTS = 15
const SAME_KCAL = 50
const PROTEIN_GAP = 5
const EATING_OUT_MIN_DAYS = 2
const WEEK_MIN_WEIGH_INS = 3
const GOOD_WEEK_PCT = 80
const TRANSIT_MIN_KG = 0.2

// Los 28 días con comidas que se revisan: hasta ayer.
export function balanceWindow(today: string): { from: string; to: string; dates: string[] } {
  const dates = Array.from({ length: BALANCE_DAYS }, (_, index) => addDays(today, index - BALANCE_DAYS))
  return { from: dates[0], to: dates[dates.length - 1], dates }
}

export function balanceDays(input: {
  views: Array<{ date: string; view: DayView }>
  confirmations: MealConfirmation[]
  extras: ExtraMeal[]
  userId: string
  today: string
  now: Date
}): ReaderDay[] {
  const { confirmations, extras, userId, now } = input
  const { dates } = balanceWindow(input.today)
  const views = input.views
    .filter((item) => dates.includes(item.date))
    .map(({ date, view }) => ({ date, view: { ...view, extraMeals: extras.filter((extra) => extra.date === date) } }))
  const complete = new Set(completeDaysOf(views, confirmations, userId))
  return views.flatMap(({ date, view }) => dayOut(date, view, confirmations, userId, now, complete.has(date)) ?? [])
}

// Fuera del plan: alguna comida cambiada, fuera o saltada, o un extra que pase del margen. La comida libre no cuenta.
export const isOffPlan = (day: ReaderDay): boolean =>
  offExtras(day.extras).length > 0 || day.meals.some((meal) => meal.state === 'changed' || meal.state === 'out' || meal.state === 'skipped')

export const planSummary = (days: ReaderDay[]): DaysSummary => daysSummary({ days, target: null })

// ---- Peso ----

export type WeightSummary = {
  trendKg: number
  sinceDay: string
  sinceKg: number
  // De las cifras redondeadas, para que cuadre con lo que se lee.
  changeKg: number
  // Falso si los pesajes empiezan bien entrado el periodo: no se puede decir «en 4 semanas».
  wholeWindow: boolean
}

const r1 = (value: number) => Math.round(value * 10) / 10

export function weightSummary(series: readonly TrendPoint[], today: string): WeightSummary | null {
  const { from } = balanceWindow(today)
  const last = series.filter((point) => point.day <= today).at(-1)
  if (!last || last.day <= from) return null
  const before = series.filter((point) => point.day <= from).at(-1)
  const start = before ?? series.find((point) => point.day > from)
  if (!start || start.day === last.day) return null
  return {
    trendKg: last.trendKg,
    sinceDay: start.day,
    sinceKg: start.trendKg,
    changeKg: r1(r1(last.trendKg) - r1(start.trendKg)),
    wholeWindow: daysBetween(from, start.day) <= 3,
  }
}

// ---- Patrones ----

export type Finding = { kind: 'weekend' | 'meal' | 'eatingOut'; title: string; detail: string }
export type Findings = { status: 'short'; mealDays: number } | { status: 'ok'; items: Finding[] }

const MEAL_PLURAL: Record<MealType, string> = { breakfast: 'desayunos', mid_morning: 'medias mañanas', lunch: 'almuerzos', snack: 'meriendas', dinner: 'cenas' }
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const isOff = (meal: ReaderMeal) => meal.state === 'changed' || meal.state === 'out' || meal.state === 'skipped'
const fullDays = (days: readonly ReaderDay[]) => days.filter((day) => day.complete && day.eaten !== null)

function weekendFinding(summary: DaysSummary): Finding | null {
  const week = planPct(summary.weekdays)
  const weekend = planPct(summary.weekend)
  if (week === null || weekend === null || Math.abs(week - weekend) < WEEKEND_GAP_POINTS) return null
  const onWeekend = weekend < week
  const title = `Te sales sobre todo ${onWeekend ? 'el fin de semana' : 'entre semana'}.`
  const a = summary.weekend.average
  const b = summary.weekdays.average
  const kcal = a && b ? Math.round(a.kcal) - Math.round(b.kcal) : 0
  const detail =
    Math.abs(kcal) >= SAME_KCAL
      ? `Los sábados y domingos suman de media ${formatDecimal(Math.abs(kcal), 0)} kcal ${kcal > 0 ? 'más' : 'menos'} al día que entre semana.`
      : `Según el plan: ${weekend} % el fin de semana y ${week} % entre semana.`
  return { kind: 'weekend', title, detail }
}

function mealFinding(days: readonly ReaderDay[], summary: DaysSummary): Finding | null {
  const row = weakestMeal(summary.meals)
  if (!row) return null
  const { meal } = row
  const off = row.all.meals - row.all.onPlan
  const ofMeal = days.flatMap((day) => day.meals.filter((item) => item.meal === meal))
  const skipped = ofMeal.filter((item) => item.state === 'skipped').length
  const article = mealWithArticle(meal).startsWith('la') ? 'la' : 'el'
  const title = `${cap(mealWithArticle(meal))} es ${article} que más ${skipped * 2 > off ? 'te saltas' : 'se sale del plan'}.`
  // Proteína que faltó, de media, en los días enteros en los que esa comida no fue la del plan.
  const gaps = fullDays(days)
    .filter((day) => day.target && day.meals.some((item) => item.meal === meal && isOff(item)))
    .map((day) => (day.target?.protein ?? 0) - (day.eaten?.protein ?? 0))
  const gap = gaps.length === 0 ? 0 : Math.round(mean(gaps))
  const count = `${off} de ${row.all.meals} ${row.all.meals === 1 ? MEAL_LABEL[meal].toLowerCase() : MEAL_PLURAL[meal]}.`
  return { kind: 'meal', title, detail: gap >= PROTEIN_GAP ? `${count} Esos días te quedaste ${gap} g por debajo en proteína.` : count }
}

function eatingOutFinding(days: readonly ReaderDay[]): Finding | null {
  const full = fullDays(days)
  const out = full.filter((day) => day.meals.some((meal) => meal.state === 'out'))
  const home = full.filter((day) => !out.includes(day))
  if (out.length < EATING_OUT_MIN_DAYS || home.length === 0) return null
  const gap = Math.round(mean(home.map((day) => day.eaten?.protein ?? 0)) - mean(out.map((day) => day.eaten?.protein ?? 0)))
  if (Math.abs(gap) < PROTEIN_GAP) return null
  return {
    kind: 'eatingOut',
    title: `Cuando comes fuera, ${gap > 0 ? 'baja' : 'sube'} la proteína.`,
    detail: `De media, ${Math.abs(gap)} g ${gap > 0 ? 'menos' : 'más'} ese día (${out.length} días).`,
  }
}

export function findPatterns(days: readonly ReaderDay[]): Findings {
  const mealDays = days.filter((day) => planCount(day.meals).meals > 0).length
  if (mealDays < PATTERN_MIN_DAYS) return { status: 'short', mealDays }
  const summary = planSummary([...days])
  const items = [weekendFinding(summary), mealFinding(days, summary), eatingOutFinding(days)].filter((item): item is Finding => item !== null)
  return { status: 'ok', items }
}

// ---- Báscula y comida ----

export type AfterOff = { kg: number; samples: number }
export type BalanceWeek = { from: string; to: string; label: string; pct: number | null; changeKg: number | null }
export type ScaleReport =
  | { status: 'short'; weighIns: number; fullDays: number }
  | {
      status: 'ok'
      points: TrendPoint[]
      offDays: string[]
      nextDay: AfterOff | null
      thirdDay: AfterOff | null
      // La subida se va sola: casi todo era agua y comida en tránsito.
      transit: boolean
      weeks: BalanceWeek[]
      weeksText: string | null
    }

function afterOff(days: readonly string[], offset: number, byDay: ReadonlyMap<string, TrendPoint>): AfterOff | null {
  const gaps = days.flatMap((day) => {
    const point = byDay.get(addDays(day, offset))
    return point ? [point.weightKg - point.trendKg] : []
  })
  return gaps.length >= SCALE_MIN_SAMPLES ? { kg: mean(gaps), samples: gaps.length } : null
}

function weekRows(series: readonly TrendPoint[], days: readonly ReaderDay[], from: string): BalanceWeek[] {
  return [0, 1, 2, 3].map((index) => {
    const start = addDays(from, index * 7)
    const end = addDays(start, 6)
    const inside = series.filter((point) => point.day >= start && point.day <= end)
    // La tendencia con la que se llegó a la semana o, sin pesajes anteriores, la del primero de ella.
    const before = series.filter((point) => point.day < start).at(-1) ?? inside[0]
    const last = inside.at(-1)
    return {
      from: start,
      to: end,
      label: formatDateRange(start, end),
      pct: planPct(planCount(days.filter((day) => day.date >= start && day.date <= end).flatMap((day) => day.meals))),
      changeKg: inside.length >= WEEK_MIN_WEIGH_INS && before && last ? last.trendKg - before.trendKg : null,
    }
  })
}

const trendMove = (kg: number) => {
  const value = r1(kg)
  return value === 0 ? 'se quedó igual' : `${value < 0 ? 'bajó' : 'subió'} ${formatDecimal(Math.abs(value), 1)} kg`
}

// Compara las semanas que siguieron el plan con las demás. Solo cuenta lo que pasó, sin decir que una cosa causó la otra;
// y si los datos no van por donde se esperaría según el objetivo, lo dice.
function compareWeeks(weeks: readonly BalanceWeek[], goal: BodyGoal | null): string | null {
  const known = weeks.filter((week): week is BalanceWeek & { pct: number; changeKg: number } => week.pct !== null && week.changeKg !== null)
  const good = known.filter((week) => week.pct >= GOOD_WEEK_PCT).map((week) => week.changeKg)
  const rest = known.filter((week) => week.pct < GOOD_WEEK_PCT).map((week) => week.changeKg)
  if (good.length === 0 || rest.length === 0) return null
  const a = mean(good)
  const b = mean(rest)
  const text = `En las semanas con al menos 8 de cada 10 comidas según el plan, tu tendencia ${trendMove(a)} de media; en las demás, ${trendMove(b)}.`
  const expected = goal === 'lose_fat' ? a < b : goal === 'gain_muscle' ? a > b : Math.abs(a) < Math.abs(b)
  return expected ? text : `${text} Con estos datos no se ve una relación clara.`
}

export function scaleReport(input: { series: readonly TrendPoint[]; days: readonly ReaderDay[]; today: string; goal: BodyGoal | null }): ScaleReport {
  const { series, days, today, goal } = input
  const { from } = balanceWindow(today)
  const points = series.filter((point) => point.day >= from && point.day <= today)
  const full = fullDays(days).length
  if (points.length < SCALE_MIN_WEIGH_INS || full < SCALE_MIN_FULL_DAYS) return { status: 'short', weighIns: points.length, fullDays: full }
  const offDays = days.filter(isOffPlan).map((day) => day.date)
  const off = new Set(offDays)
  const byDay = new Map(points.map((point) => [point.day, point]))
  const nextDay = afterOff(offDays, 1, byDay)
  // Tres días después solo dice algo si entre medias no hubo otra salida.
  const thirdDay = afterOff(offDays.filter((day) => !off.has(addDays(day, 1)) && !off.has(addDays(day, 2))), 3, byDay)
  const weeks = weekRows(series.filter((point) => point.day <= today), days, from)
  return {
    status: 'ok',
    points,
    offDays,
    nextDay,
    thirdDay,
    transit: nextDay !== null && thirdDay !== null && r1(nextDay.kg) >= TRANSIT_MIN_KG && thirdDay.kg < nextDay.kg / 2,
    weeks,
    weeksText: compareWeeks(weeks, goal),
  }
}

// ---- Cuándo toca ----

// Toca si en este ciclo (desde la fecha de la próxima revisión, o los 14 días antes de ella) no hay ninguna guardada; sin
// fecha, o con una tan lejana que el ciclo aún no ha empezado, si no hay ninguna en los últimos 14 días.
export function balanceCycleStart(nextReviewOn: string | null, today: string): string {
  const recent = addDays(today, 1 - REVIEW_EVERY_DAYS)
  if (!nextReviewOn) return recent
  const cycle = nextReviewOn <= today ? nextReviewOn : addDays(nextReviewOn, -REVIEW_EVERY_DAYS)
  return cycle <= today ? cycle : recent
}

export function balanceDue(nextReviewOn: string | null, today: string, reviewedOn: readonly string[]): boolean {
  const start = balanceCycleStart(nextReviewOn, today)
  return !reviewedOn.some((day) => day >= start)
}

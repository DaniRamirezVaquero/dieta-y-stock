import type { DailyActivity } from '@/lib/activity'
import { ACTIVITY_MIN_DAYS } from '@/lib/activity'
import { addDays, isoWeekday } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { projectedDay } from '@/lib/dayProjection'
import { isNoPlanDay, type DayView } from '@/lib/dayView'
import { MEAL_ORDER, MEAL_LABEL, WEEKDAY_SHORT, mealWithArticle, type MealType } from '@/lib/dietLabels'
import { eatenOn } from '@/lib/freeMealIntake'
import type { MealConfirmation } from '@/lib/mealLogs'
import { plannedMealMacros } from '@/lib/mealIntake'
import type { Macros } from '@/lib/nutrition'
import { completeDaysOf } from '@/lib/proteinWeekData'
import { needsConfirmation } from '@/lib/pendingMeals'
import { belowProteinTarget, targetFit } from '@/lib/targetTolerance'
import type { DailyTarget } from '@/lib/targets'

// Pestaña «Comida» de «Progreso» (fase 38, absorbida por la 43). Todo es lógica pura sobre lo que ya lee `loadRange`:
// los días pasados (sin hoy, como la media de 7 días del perfil), sus vistas (con el objetivo de cada día) y las confirmaciones.
export type FoodPeriod = 'week' | 'month'
export const FOOD_PERIOD_DAYS: Record<FoodPeriod, number> = { week: 7, month: 28 }

// Un día de entreno si su gasto activo llega a esta proporción de la mediana de la persona (con ≥ ACTIVITY_MIN_DAYS días de datos).
export const TRAINING_FACTOR = 1.25
// Hasta cuántos días se nombran en una frase; el resto, «y N más».
const NAMED_DAYS = 4

// complete: todas las comidas con su registro y macros (entra en las medias); incomplete: faltan comidas por apuntar;
// empty: la persona no estaba en el plan ese día o no tenía comidas que confirmar.
export type FoodDayState = 'complete' | 'incomplete' | 'empty'
export type FoodDay = {
  date: string
  state: FoodDayState
  eaten: Macros | null
  target: DailyTarget | null
  // Lo que da el plan del día entero (null sin porciones: sin objetivo o fuera del plan).
  plannedProtein: number | null
  // Proteína por comida (solo se usa en los días completos).
  mealProtein: Partial<Record<MealType, number>>
  away: MealType[]
  free: MealType[]
  // null = no se sabe (sin Health Connect o sin datos ese día).
  training: boolean | null
}

export type Part = { text: string; bold?: boolean }
export type PatternKind = 'low' | 'plan' | 'incomplete' | 'ok'
export type Pattern = { kind: PatternKind; parts: Part[] }
export type MealShare = { meal: MealType; label: string; grams: number; pct: number }
export type FoodTargets = { kcal: number; proteinG: number; proteinMinG: number; carbsG: number; fatG: number }
export type FoodReport = {
  from: string
  to: string
  days: FoodDay[]
  completeCount: number
  incompleteDays: string[]
  averages: Macros | null
  // La referencia de las líneas: la media de los objetivos de los días completos (o el último objetivo del periodo).
  target: FoodTargets | null
  patterns: Pattern[]
  meals: MealShare[]
}

// Se juzga la cifra redondeada que se lee.
export const lowProtein = (protein: number, targetG: number): boolean => belowProteinTarget(Math.round(protein), Math.round(targetG))

// Cifra redondeada con separador de miles: 1988 → «1.988».
export const num = (value: number): string => formatDecimal(Math.round(value), 0)

const sameDay = (date: string) => (confirmation: MealConfirmation) => confirmation.date === date

// Con el gasto total menos el basal, como el objetivo: las kcal activas del reloj vienen duplicadas.
function isTraining(activity: DailyActivity[] | null, userId: string, date: string, basal: number | null): boolean | null {
  if (!activity || basal === null) return null
  const rows = activity.filter((row) => row.userId === userId && row.totalKcal !== null)
  if (rows.length < ACTIVITY_MIN_DAYS) return null
  const today = rows.find((row) => row.day === date)
  if (!today) return null
  const active = (row: DailyActivity) => Math.max(0, (row.totalKcal as number) - basal)
  const sorted = rows.map(active).sort((a, b) => a - b)
  const middle = sorted.length >> 1
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
  // Con el reloj a ratos, la mitad de los días pueden quedar por debajo del basal: no se puede saber.
  return median > 0 ? active(today) >= median * TRAINING_FACTOR : null
}

function buildDay(
  date: string,
  view: DayView,
  confirmations: MealConfirmation[],
  complete: Set<string>,
  userId: string,
  now: Date,
  activity: DailyActivity[] | null,
): FoodDay {
  const person = view.people.find((item) => item.member.userId === userId)
  const hasMeals = view.menu.some(needsConfirmation)
  const noPlan = person ? isNoPlanDay(person, view.menu) : false
  const logs = confirmations.filter(sameDay(date)).flatMap((confirmation) => {
    const log = confirmation.logs.find((item) => item.userId === userId)
    return log ? [{ meal: confirmation.meal, log }] : []
  })
  // Un día sin plan sin nada registrado es un día vacío, no incompleto: no falta nada por apuntar (mejora 104).
  const state: FoodDayState =
    !person || !hasMeals || (noPlan && logs.length === 0) ? 'empty' : complete.has(date) ? 'complete' : 'incomplete'
  const empty: FoodDay = { date, state, eaten: null, target: null, plannedProtein: null, mealProtein: {}, away: [], free: [], training: null }
  if (!person || state === 'empty') return empty
  const mealProtein: Partial<Record<MealType, number>> = {}
  for (const { meal, log } of logs) mealProtein[meal] = (mealProtein[meal] ?? 0) + (log.macros?.protein ?? 0)
  // Las libres sin registro valen «normal» (como en `eatenOn`); en un día sin plan no se deriva nada.
  const freeMeals = noPlan ? [] : view.menu.filter((entry) => entry.isFree).map((entry) => entry.meal)
  for (const meal of freeMeals) {
    if (logs.some((item) => item.meal === meal)) continue
    const planned = plannedMealMacros(person, meal, view.menu)
    if (planned) mealProtein[meal] = (mealProtein[meal] ?? 0) + planned.protein
  }
  const away = logs.filter((item) => item.log.status === 'away').map((item) => item.meal)
  const free = [...new Set([...freeMeals, ...logs.filter((item) => item.log.status === 'free').map((item) => item.meal)])]
  return {
    date,
    state,
    eaten: eatenOn(view, confirmations.filter(sameDay(date)), date, now, userId),
    target: person.status.status === 'ready' ? person.status.target : null,
    plannedProtein: person.portions && !noPlan ? projectedDay(view, person, [], date).protein : null,
    mealProtein,
    away,
    free,
    training: isTraining(activity, userId, date, person.status.status === 'ready' ? person.status.target.bmrKcal : null),
  }
}

const dayName = (date: string, withMonth: boolean): string => {
  const base = `${WEEKDAY_SHORT[isoWeekday(date)].toLowerCase()} ${Number(date.slice(8, 10))}`
  return withMonth ? `${base} ${MONTHS[Number(date.slice(5, 7)) - 1]}` : base
}
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function joinNames(names: string[]): string {
  if (names.length <= NAMED_DAYS) return names.join(', ')
  return `${names.slice(0, NAMED_DAYS).join(', ')} y ${names.length - NAMED_DAYS} más`
}

const average = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length

function averageTarget(days: FoodDay[], fallback: FoodDay[]): FoodTargets | null {
  const targets = days.flatMap((day) => (day.target ? [day.target] : []))
  const source = targets.length > 0 ? targets : fallback.flatMap((day) => (day.target ? [day.target] : [])).slice(-1)
  if (source.length === 0) return null
  return {
    kcal: average(source.map((item) => item.kcal)),
    proteinG: average(source.map((item) => item.proteinG)),
    proteinMinG: average(source.map((item) => item.proteinMinG)),
    carbsG: average(source.map((item) => item.carbsG)),
    fatG: average(source.map((item) => item.fatG)),
  }
}

// Qué tienen en común los días por debajo del objetivo: solo lo que comparten todos.
function commonText(low: FoodDay[]): string {
  const items: string[] = []
  if (low.every((day) => day.away.length > 0)) {
    const shared = MEAL_ORDER.filter((meal) => low.every((day) => day.away.includes(meal)))
    items.push(shared.length > 0 ? `${mealWithArticle(shared[0])} fuera` : 'alguna comida fuera')
  }
  if (low.every((day) => day.free.length > 0)) items.push('una comida libre')
  if (low.every((day) => day.training === true)) items.push('entreno')
  const subject = low.length === 1 ? 'Ese día' : low.length === 2 ? 'Los dos' : 'Todos'
  return items.length === 0 ? 'Sin nada en común claro.' : `${subject} con ${items.join(' y ')}.`
}

function lowDaysPatterns(low: FoodDay[], withMonth: boolean): Pattern[] {
  const names = low.map((day) => `${dayName(day.date, withMonth)}, ${Math.round(day.eaten?.protein ?? 0)} g`)
  const lead = low.length === 1 ? '1 día por debajo del objetivo' : `${low.length} días por debajo del objetivo`
  const patterns: Pattern[] = [
    { kind: 'low', parts: [{ text: lead, bold: true }, { text: ` (${low.length > NAMED_DAYS ? joinNames(names) : names.join('; ')}). ${commonText(low)}` }] },
  ]
  const known = low.filter((day) => day.plannedProtein !== null && day.target)
  if (known.length === 0) return patterns
  const short = known.filter((day) => targetFit(day.plannedProtein as number, (day.target as DailyTarget).proteinG) === 'below').length
  const total = known.length
  const subject = total === 1 ? 'Ese día' : `En esos ${total} días`
  if (short === total) {
    patterns.push({ kind: 'plan', parts: [{ text: `${subject} el plan ` }, { text: 'ya no llegaba', bold: true }, { text: ': ni comiéndolo todo se llegaba al objetivo.' }] })
  } else if (short === 0) {
    patterns.push({ kind: 'plan', parts: [{ text: `${subject} el plan sí llegaba: ` }, { text: 'se comió menos', bold: true }, { text: ' de lo previsto.' }] })
  } else {
    patterns.push({
      kind: 'plan',
      parts: [
        { text: `En ${short} de esos ${total} días el plan ` },
        { text: 'ya no llegaba', bold: true },
        { text: `; en ${total - short}, ` },
        { text: 'se comió menos', bold: true },
        { text: ' de lo previsto.' },
      ],
    })
  }
  return patterns
}

export function buildFoodReport(input: {
  views: Array<{ date: string; view: DayView }>
  confirmations: MealConfirmation[]
  activity: DailyActivity[] | null
  userId: string
  today: string
  period: FoodPeriod
  now: Date
}): FoodReport {
  const { userId, today, period, now } = input
  const length = FOOD_PERIOD_DAYS[period]
  const dates = Array.from({ length }, (_, index) => addDays(today, index - length))
  const views = input.views.filter((item) => dates.includes(item.date))
  const complete = new Set(completeDaysOf(views, input.confirmations, userId))
  const days = dates.map((date) => {
    const found = views.find((item) => item.date === date)
    return found
      ? buildDay(date, found.view, input.confirmations, complete, userId, now, input.activity)
      : ({ date, state: 'empty', eaten: null, target: null, plannedProtein: null, mealProtein: {}, away: [], free: [], training: null } satisfies FoodDay)
  })
  const done = days.filter((day) => day.state === 'complete' && day.eaten !== null)
  const incompleteDays = days.filter((day) => day.state === 'incomplete').map((day) => day.date)
  const withMonth = period === 'month'
  const target = averageTarget(done, days)

  const averages: Macros | null =
    done.length === 0
      ? null
      : {
          kcal: average(done.map((day) => (day.eaten as Macros).kcal)),
          protein: average(done.map((day) => (day.eaten as Macros).protein)),
          carbs: average(done.map((day) => (day.eaten as Macros).carbs)),
          fat: average(done.map((day) => (day.eaten as Macros).fat)),
        }

  // La misma vara que «Hoy» (objetivo −8 %); el mínimo queda solo de referencia.
  const low = done.filter((day) => day.target !== null && lowProtein((day.eaten as Macros).protein, day.target.proteinG))
  const patterns: Pattern[] = []
  if (low.length > 0) patterns.push(...lowDaysPatterns(low, withMonth))
  else if (done.some((day) => day.target !== null)) patterns.push({ kind: 'ok', parts: [{ text: 'Ningún día por debajo del objetivo de proteína', bold: true }, { text: ' en este periodo.' }] })
  if (incompleteDays.length === 1) {
    patterns.push({ kind: 'incomplete', parts: [{ text: 'El ' }, { text: dayName(incompleteDays[0], withMonth), bold: true }, { text: ' tiene comidas sin apuntar: no cuenta en las medias.' }] })
  } else if (incompleteDays.length > 1) {
    const names = joinNames(incompleteDays.map((date) => dayName(date, withMonth)))
    patterns.push({ kind: 'incomplete', parts: [{ text: `${incompleteDays.length} días`, bold: true }, { text: ` tienen comidas sin apuntar (${names}): no cuentan en las medias.` }] })
  }

  const perMeal = MEAL_ORDER.map((meal) => ({
    meal,
    label: MEAL_LABEL[meal],
    grams: done.length === 0 ? 0 : done.reduce((sum, day) => sum + (day.mealProtein[meal] ?? 0), 0) / done.length,
  })).filter((item) => item.grams > 0)
  const top = Math.max(...perMeal.map((item) => item.grams), 1)
  const meals = perMeal.map((item) => ({ ...item, pct: Math.round((item.grams / top) * 100) }))

  return { from: dates[0], to: dates[dates.length - 1], days, completeCount: done.length, incompleteDays, averages, target, patterns, meals }
}

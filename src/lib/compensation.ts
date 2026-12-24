import { cutDay, type CutMeal, type MealCut } from '@/lib/compensationCut'
import { cutLines, followerGrams } from '@/lib/compensationLines'
import { projectedDay } from '@/lib/dayProjection'
import { isNoPlanDay, type DayPerson, type DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { withAutoAway } from '@/lib/mealAutoAway'
import { plannedMealMacros } from '@/lib/mealIntake'
import type { MealConfirmation } from '@/lib/mealLogs'
import { addMacros, macrosOfGrams, scaleMacros, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import { confirmStarted, hasLog, needsConfirmation } from '@/lib/pendingMeals'

// Compensar un exceso aligerando lo que queda del día (issue 108, primera tanda). Lógica pura: nada se guarda aquí.
// El resultado es JSON plano; se aplica al día con compensationApply.ts.

// Parte sobre el objetivo a partir de la cual se ofrece (estrictamente mayor).
export const ESTIMATED_EXCESS_PCT = 15
export const EXACT_EXCESS_PCT = 10
const PERCENT_TOTAL = 100

export type CompensationLine = {
  ingredientId: string
  foodId: string
  fromGrams: number
  grams: number
  // Unidades resultantes (huevo, lata…); null si va en gramos.
  units: number | null
}
export type CompensatedMeal = {
  meal: MealType
  // La opción sobre la que se calculó: si la persona cambia de opción, ya no vale.
  optionId: string
  // La comida desaparece (solo la merienda). El batido y lo añadido a mano siguen.
  dropped: boolean
  // Solo las líneas que cambian; vacías si `dropped`.
  lines: CompensationLine[]
  // La comida entera, con su batido y lo añadido.
  before: Macros
  after: Macros
}
export type Compensation = {
  userId: string
  date: string
  targetKcal: number
  thresholdPct: number
  // Previsión neta de kcal antes y después.
  forecastKcal: number
  afterKcal: number
  meals: CompensatedMeal[]
}

export type Excess = {
  person: DayPerson
  forecast: Macros
  targetKcal: number
  targetProtein: number
  thresholdPct: number
  // Comidas en casa sin confirmar.
  pending: MealType[]
}

// Kcal que siguen por encima del objetivo: el exceso sin compensar.
export const remainingKcal = ({ afterKcal, targetKcal }: Pick<Compensation, 'afterKcal' | 'targetKcal'>): number =>
  Math.max(0, Math.round(afterKcal - targetKcal))

// ¿Hay en la previsión alguna cifra estimada? Comida fuera (también la derivada), libre o puntual estimada.
function hasEstimate(view: DayView, person: DayPerson, logged: MealConfirmation[], date: string, now: Date): boolean {
  const { userId } = person.member
  const estimatedLog = logged.some((confirmation) =>
    confirmation.logs.some((log) => log.userId === userId && log.macros !== null && (log.status === 'away' || log.status === 'free')),
  )
  const derivedFree = view.menu.some(
    (entry) => entry.isFree && !hasLog(logged, date, entry.meal, userId) && confirmStarted(date, entry.meal, now, person.mealTimes),
  )
  const extra = (view.extraMeals ?? []).some(
    (item) => item.date === date && item.people.some((diner) => diner.userId === userId && diner.source === 'estimate' && diner.macros),
  )
  return estimatedLog || derivedFree || extra
}

// El disparador. `view` es el día sin compensar. null: no hay nada que ofrecer.
export function detectExcess(view: DayView, userId: string, date: string, now: Date): Excess | null {
  const person = view.people.find((item) => item.member.userId === userId)
  if (!person?.portions || person.status.status !== 'ready' || isNoPlanDay(person, view.menu)) return null
  const logged = withAutoAway({ menu: view.menu, people: [person], confirmations: view.confirmations }, date, now)
  const pending = person.menu
    .filter(
      (entry) =>
        needsConfirmation(entry) &&
        !person.awayMeals.includes(entry.meal) &&
        !hasLog(logged, date, entry.meal, userId) &&
        person.portions?.meals[entry.meal] !== undefined,
    )
    .map((entry) => entry.meal)
  if (pending.length === 0) return null

  const forecast = projectedDay(view, person, logged, date)
  const { kcal: targetKcal, proteinG: targetProtein } = person.status.target
  const thresholdPct = hasEstimate(view, person, logged, date, now) ? ESTIMATED_EXCESS_PCT : EXACT_EXCESS_PCT
  if (Math.round(forecast.kcal) * PERCENT_TOTAL <= targetKcal * (PERCENT_TOTAL + thresholdPct)) return null
  return { person, forecast, targetKcal, targetProtein, thresholdPct, pending }
}

type Candidate = CutMeal & { optionId: string; before: Macros }

function candidates(view: DayView, { person, pending }: Excess): Candidate[] {
  const shake = person.portions?.shake ?? null
  return pending.flatMap((meal): Candidate[] => {
    const entry = person.menu.find((item) => item.meal === meal)
    const portion = person.portions?.meals[meal]
    if (!entry?.option || !portion) return []
    const food = shake?.meal === meal ? view.catalog.foods.get(shake.foodId) : undefined
    const shakeMacros = food && shake ? macrosOfGrams(food, shake.grams) : ZERO_MACROS
    return [
      {
        meal,
        optionId: entry.option.id,
        lines: cutLines(entry, portion, view.catalog),
        removable: portion.replacedByShake ? ZERO_MACROS : addMacros(portion.macros, scaleMacros(shakeMacros, -1)),
        before: plannedMealMacros(person, meal, person.menu) as Macros,
      },
    ]
  })
}

function changedLines(candidate: Candidate, cut: MealCut): CompensationLine[] {
  if (cut.dropped) return []
  return candidate.lines.flatMap((line, index): CompensationLine[] => {
    const grams = cut.grams[index]
    if (grams >= line.grams) return []
    const leader = {
      ingredientId: line.ingredientId,
      foodId: line.foodId,
      fromGrams: line.grams,
      grams,
      units: line.unitGrams === null ? null : grams / line.unitGrams,
    }
    const followers = line.followers.map((follower) => ({
      ingredientId: follower.ingredientId,
      foodId: follower.foodId,
      fromGrams: follower.grams,
      grams: followerGrams(line, follower, grams),
      units: null,
    }))
    return [leader, ...followers]
  })
}

// La propuesta para una persona. Sin exceso: null. Con exceso pero sin nada que recortar, `meals` va vacío y
// `remainingKcal` dice cuánto queda sin compensar.
export function proposeCompensation(view: DayView, userId: string, date: string, now: Date): Compensation | null {
  const excess = detectExcess(view, userId, date, now)
  if (!excess) return null
  const { forecast, targetKcal, targetProtein, thresholdPct } = excess
  const options = candidates(view, excess)
  const cuts = cutDay({ meals: options, forecast, target: { kcal: targetKcal, protein: targetProtein } })
  const meals = options.flatMap((candidate, index): CompensatedMeal[] => {
    const cut = cuts[index]
    const lines = changedLines(candidate, cut)
    if (!cut.dropped && lines.length === 0) return []
    const { meal, optionId, before } = candidate
    return [{ meal, optionId, dropped: cut.dropped, lines, before, after: addMacros(before, scaleMacros(cut.cut, -1)) }]
  })
  const saved = meals.reduce((sum, meal) => sum + meal.before.kcal - meal.after.kcal, 0)
  return { userId, date, targetKcal, thresholdPct, forecastKcal: forecast.kcal, afterKcal: forecast.kcal - saved, meals }
}

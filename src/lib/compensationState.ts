import { detectExcess, proposeCompensation, remainingKcal, type CompensatedMeal, type Compensation } from '@/lib/compensation'
import { undoMealCompensation } from '@/lib/compensationApply'
import type { CompensationRecord } from '@/lib/compensationRecord'
import { todayISO } from '@/lib/dates'
import { projectedDay } from '@/lib/dayProjection'
import type { DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { withAutoAway } from '@/lib/mealAutoAway'
import { hasLog } from '@/lib/pendingMeals'
import { targetFit } from '@/lib/targetTolerance'

// Lo que «Hoy» tiene que enseñar de la compensación de una persona (issue 108). Puro.

export type CompensationState = {
  record: CompensationRecord | null
  // Lo que se puede aceptar ahora (con exceso, comidas que aligerar y sin haberlo rechazado hoy).
  offer: Compensation | null
  // Lo ya aceptado.
  accepted: Compensation | null
  // Kcal que quedan por encima sin poder compensar (0 si no hay nada que avisar).
  uncompensatedKcal: number
  // Comidas aligeradas que aún se pueden devolver a su cantidad (sin confirmar ni cocinadas).
  undoable: MealType[]
  // Hay algo aceptado y, sin aligerar, el día ya no pasaría del umbral.
  noLongerNeeded: boolean
}

const IDLE: Omit<CompensationState, 'record'> = {
  offer: null,
  accepted: null,
  uncompensatedKcal: 0,
  undoable: [],
  noLongerNeeded: false,
}

// Cocinada: alguien ya ha comido de la olla. Confirmada: la persona ya tiene registro.
const isFixed = (view: DayView, userId: string, date: string, meal: MealType): boolean =>
  hasLog(view.confirmations, date, meal, userId) ||
  view.confirmations.some((item) => item.date === date && item.meal === meal && item.logs.some((log) => log.fromPot))

export function compensationState(view: DayView, userId: string, date: string, now: Date): CompensationState {
  const record = view.records?.find((item) => item.userId === userId && item.date === date) ?? null
  const person = view.people.find((item) => item.member.userId === userId)
  // Solo hoy: nada se traslada a otro día.
  if (date !== todayISO(now) || !person || person.status.status !== 'ready') return { record, ...IDLE }

  const accepted = record?.compensation ?? null
  // Con el stock libre aún en camino, la propuesta espera: si no, saldría primero sin la cena ligera.
  const proposal = record?.choice === 'rejected' || view.reserved === null ? null : proposeCompensation(view, userId, date, now)
  const offer = proposal && proposal.meals.length > 0 ? proposal : null
  const forecast = projectedDay(view, person, withAutoAway(view, date, now), date).kcal
  const target = person.status.target.kcal
  const over = targetFit(forecast, target) === 'above' ? Math.max(0, Math.round(forecast - target)) : 0
  // Sin aceptar nada, solo se avisa si ni siquiera hay qué aligerar.
  const uncompensatedKcal = offer ? 0 : accepted ? over : proposal ? remainingKcal(proposal) : 0
  const undoable = (accepted?.meals ?? []).map((item) => item.meal).filter((meal) => !isFixed(view, userId, date, meal))
  const noLongerNeeded = undoable.length > 0 && detectExcess(view.uncompensated ?? view, userId, date, now) === null
  return { record, offer, accepted, uncompensatedKcal, undoable, noLongerNeeded }
}

function mergeMeal(prev: CompensatedMeal | undefined, next: CompensatedMeal): CompensatedMeal {
  if (!prev || prev.optionId !== next.optionId) return next
  if (next.light) return { ...next, before: prev.before }
  const lines = new Map(prev.lines.map((line) => [`${line.ingredientId}:${line.foodId}`, line]))
  for (const line of next.lines) {
    const key = `${line.ingredientId}:${line.foodId}`
    lines.set(key, { ...line, fromGrams: lines.get(key)?.fromGrams ?? line.fromGrams })
  }
  return { ...next, lines: next.dropped ? [] : [...lines.values()], before: prev.before }
}

// Aceptar otra vez (el exceso creció): se suma a lo ya aligerado, conservando las cantidades de partida.
export function mergeCompensation(prev: Compensation | null, next: Compensation): Compensation {
  if (!prev) return next
  const meals = new Map(prev.meals.map((meal) => [meal.meal, meal]))
  for (const meal of next.meals) meals.set(meal.meal, mergeMeal(meals.get(meal.meal), meal))
  return { ...next, forecastKcal: prev.forecastKcal, meals: [...meals.values()] }
}

// Devuelve esas comidas a su cantidad; null si no queda ninguna aligerada.
export const undoMeals = (compensation: Compensation, meals: MealType[]): Compensation | null =>
  meals.reduce<Compensation | null>((current, meal) => current && undoMealCompensation(current, meal), compensation)

import type { Catalog } from '@/lib/dayPortions'
import type { MenuEntry } from '@/lib/dayMenu'
import { eatingAtHome, isNoPlanDay, type DayPerson, type DayView } from '@/lib/dayView'
import { rotationWeekOn } from '@/lib/diets'
import { extraMealIntake, EXTRA_DEFAULT_TITLE, type ExtraMeal } from '@/lib/extraMeals'
import { eatenOn } from '@/lib/freeMealIntake'
import { isEstimated, SIZE_TEXT } from '@/lib/mealConfirmationText'
import { plannedMealMacros } from '@/lib/mealIntake'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import { beyondMargin } from '@/lib/planMargin'
import type { ReaderDay, ReaderExtra, ReaderMeal, ReaderMealState, ReaderTarget } from '@/lib/readerReport'
import type { DailyTarget } from '@/lib/targets'

// Un día de una persona con el estado de cada comida (según el plan, cambiada, fuera…). Lo usan el informe del
// nutricionista (src/reader/report.ts) y la revisión «Cómo ha ido» (progressBalance.ts): una sola clasificación.

export const targetOut = (target: DailyTarget): ReaderTarget => ({
  kcal: target.kcal,
  protein: target.proteinG,
  carbs: target.carbsG,
  fat: target.fatG,
  proteinMin: target.proteinMinG,
})

const joinNames = (names: string[]): string | null => {
  const unique = [...new Set(names)]
  return unique.length === 0 ? null : unique.length === 1 ? unique[0] : `${unique.slice(0, -1).join(', ')} y ${unique[unique.length - 1]}`
}

// Lo que añadió esa persona a la comida al confirmarla.
const addedBy = (log: MealLog) => (log.detail?.added ?? []).filter((item) => item.userId === log.userId)

function eatenText(log: MealLog, planned: string | null, catalog: Catalog): string | null {
  if (log.estimate?.text) return log.estimate.text
  if (log.status === 'other') {
    return joinNames((log.detail?.other ?? []).flatMap((item) => (item.kind === 'food' ? catalog.foods.get(item.foodId)?.name : catalog.dishes.get(item.dishId)?.name) ?? []))
  }
  if (log.status === 'away') return isEstimated(log) ? 'Fuera de casa' : `Fuera de casa, ración ${SIZE_TEXT[log.awaySize ?? 'normal']}`
  const added = log.status === 'adjusted' ? joinNames(addedBy(log).flatMap((item) => catalog.foods.get(item.foodId)?.name ?? [])) : null
  return added === null ? null : `${planned ?? 'Lo del plan'}, con ${added}`
}

// `plannedKcal`: lo que daba el plan en esa comida; sin ello (dietas ya resumidas) un ajuste cuenta como plan.
export function stateOf(log: MealLog, isFree: boolean, plannedKcal: number | null = null): ReaderMealState {
  switch (log.status) {
    case 'eaten':
      return isFree ? 'free' : 'plan'
    // Retocar el plato del plan (gramos, quitar, sustituir o añadir) sigue siendo el plan si las kcal no se alejan.
    case 'adjusted':
      if (isFree) return 'free'
      return plannedKcal !== null && log.macros && beyondMargin(log.macros.kcal - plannedKcal) ? 'changed' : 'plan'
    case 'away':
      return 'out'
    case 'other':
      return 'changed'
    case 'skipped':
      return 'skipped'
    case 'free':
      return 'free'
    default:
      return 'unrecorded'
  }
}

function mealOut(entry: MenuEntry, person: DayPerson, view: DayView, log: MealLog | null, noPlan: boolean): ReaderMeal {
  const planned = noPlan || entry.isFree ? null : (entry.option?.name ?? null)
  if (!log) {
    // Una comida libre no pide registro: vale su parte del objetivo, como en «Hoy».
    const free = entry.isFree && !noPlan
    const state = noPlan ? 'none' : free ? 'free' : 'unrecorded'
    return { meal: entry.meal, state, planned, eaten: null, macros: free ? plannedMealMacros(person, entry.meal, view.menu) : null, approx: free }
  }
  const plannedKcal = log.status === 'adjusted' ? (plannedMealMacros(eatingAtHome(view, person, entry.meal), entry.meal, person.menu)?.kcal ?? null) : null
  const state = stateOf(log, entry.isFree, plannedKcal)
  const eaten = eatenText(log, planned, view.catalog) ?? (state === 'changed' && log.status === 'adjusted' ? `${planned ?? 'Lo del plan'}, con otras cantidades` : null)
  return { meal: entry.meal, state, planned, eaten, macros: log.macros, approx: state === 'out' || state === 'free' }
}

function extraOut(extra: ExtraMeal, userId: string, catalog: Catalog): ReaderExtra[] {
  const mine = extra.people.find((person) => person.userId === userId && person.confirmedAt !== null)
  if (!mine) return []
  const foods = joinNames(mine.items.flatMap((item) => catalog.foods.get(item.foodId)?.name ?? []))
  return [
    {
      name: extra.name ?? mine.estimate?.text ?? foods ?? EXTRA_DEFAULT_TITLE,
      time: extra.time,
      macros: extraMealIntake(mine),
      approx: mine.source === 'estimate',
    },
  ]
}

export function dayOut(date: string, view: DayView, confirmations: MealConfirmation[], userId: string, now: Date, complete: boolean): ReaderDay | null {
  const person = view.people.find((item) => item.member.userId === userId)
  if (!person) return null
  const noPlan = isNoPlanDay(person, view.menu)
  const ofDay = confirmations.filter((item) => item.date === date)
  const logOf = (entry: MenuEntry) => ofDay.find((item) => item.meal === entry.meal)?.logs.find((log) => log.userId === userId) ?? null
  const first = person.planMenu.find((entry) => !entry.shakeCreated)
  return {
    date,
    dietId: first?.diet.id ?? null,
    week: first ? rotationWeekOn(first.diet, date) : null,
    meals: person.planMenu.map((entry) => mealOut(entry, person, view, logOf(entry), noPlan)),
    extras: (view.extraMeals ?? []).flatMap((extra) => extraOut(extra, userId, view.catalog)),
    eaten: eatenOn(view, ofDay, date, now, userId),
    target: person.status.status === 'ready' ? targetOut(person.status.target) : null,
    complete,
  }
}

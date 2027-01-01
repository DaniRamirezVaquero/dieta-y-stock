import { daysBetween, formatDayShort, isoWeekday } from '@/lib/dates'
import { MEAL_LABEL, MEAL_ORDER, WEEKDAY_LABEL, type MealType } from '@/lib/dietLabels'
import { formatNumber } from '@/lib/nutrition'
import type { NeedUse } from '@/lib/shoppingNeeds'

export const MAX_USES_SHOWN = 8

// Primero por día y, dentro del día, por el orden de las comidas.
export function sortUses(uses: readonly NeedUse[]): NeedUse[] {
  return [...uses].sort((a, b) => a.date.localeCompare(b.date) || MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal))
}

// Las tres partes de una línea: «Lun 9 nov · Almuerzo», el plato (sin plato, el batido) con su corte entre paréntesis
// si lo tiene, y «200 g».
export function describeUse(use: NeedUse): { when: string; what: string; amount: string } {
  return {
    when: `${formatDayShort(use.date)} · ${MEAL_LABEL[use.meal]}`,
    what: use.dishName === null ? 'Batido' : use.prep ? `${use.dishName} (${use.prep})` : use.dishName,
    amount: `${formatNumber(use.grams)} g`,
  }
}

// «cena del jueves»; a una semana o más, con la fecha («cena del jue 12 nov») para no confundir dos jueves.
export function mealDayText({ date, meal }: { date: string; meal: MealType }, today: string): string {
  const day = Math.abs(daysBetween(today, date)) < 7 ? WEEKDAY_LABEL[isoWeekday(date)] : formatDayShort(date)
  return `${MEAL_LABEL[meal].toLowerCase()} del ${day.toLowerCase()}`
}

const MAX_COVERED_USES = 3

// Las comidas que piden un alimento ya cubierto, en orden y sin repetir: como mucho 3 y «y N más».
export function coveredUsesText(uses: readonly NeedUse[], today: string): string {
  const meals = [...new Map(sortUses(uses).map((use) => [`${use.date}|${use.meal}`, use])).values()]
  const shown = meals.slice(0, MAX_COVERED_USES).map((use) => mealDayText(use, today))
  const more = meals.length - shown.length
  const text = more > 0 ? `${shown.join(', ')} y ${more} más` : shown.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// La línea bajo «Por qué…» en Compra (#283): «2 comidas: mar cena y vie almuerzo», en orden de fecha, sin repetir y
// nombrando como mucho dos cuando son más. A una semana o más lleva el número del día («mar 12 cena»).
export function mealsSummary(uses: readonly NeedUse[], today: string): string | null {
  const meals = [...new Map(sortUses(uses).map((use) => [`${use.date}|${use.meal}`, use])).values()]
  if (meals.length === 0) return null
  const named = meals.slice(0, 2).map((use) => {
    const day = WEEKDAY_LABEL[isoWeekday(use.date)].slice(0, 3).toLowerCase()
    const date = Math.abs(daysBetween(today, use.date)) < 7 ? day : `${day} ${Number(use.date.slice(8))}`
    const batch = meals.length === 1 && use.dishName === null ? ' (batido)' : ''
    return `${date} ${MEAL_LABEL[use.meal].toLowerCase()}${batch}`
  })
  const more = meals.length - named.length
  const list = more > 0 ? `${named.join(', ')} y ${more} más` : named.join(' y ')
  return `${meals.length} ${meals.length === 1 ? 'comida' : 'comidas'}: ${list}`
}

import { daysBetween, formatDayShort, isoWeekday } from '@/lib/dates'
import { MEAL_LABEL, MEAL_ORDER, WEEKDAY_LABEL, type MealType } from '@/lib/dietLabels'
import { formatNumber } from '@/lib/nutrition'
import type { NeedUse } from '@/lib/shoppingNeeds'

export const MAX_USES_SHOWN = 8

// Solo lo que se cocina (almuerzo y cena): lo de desayuno, media mañana o merienda no necesita explicación.
export function cookedUses(uses: readonly NeedUse[]): NeedUse[] {
  return uses.filter((use) => use.meal === 'lunch' || use.meal === 'dinner')
}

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

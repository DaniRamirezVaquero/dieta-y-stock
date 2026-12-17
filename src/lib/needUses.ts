import { formatDayShort } from '@/lib/dates'
import { MEAL_LABEL, MEAL_ORDER } from '@/lib/dietLabels'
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

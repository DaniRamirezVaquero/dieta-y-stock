import { addDays } from '@/lib/dates'
import type { Diet } from '@/lib/diets'
import type { PlanDay, PlannedMeal } from '@/lib/planResolve'

export const FREE_MEAL_TEXT = 'Comida libre'

export type FridgeMeal = { text: string; free: boolean }
// null = la dieta no tiene esa comida ese día.
export type FridgeDay = { date: string; lunch: FridgeMeal | null; dinner: FridgeMeal | null }
export type FridgeSheet = { days: FridgeDay[]; dietNames: string }

// Lo que dice la dieta, no lo que se ha elegido en «Plan»: un papel no puede seguir los cambios (fase 56).
function fridgeMeal(meal: PlannedMeal | undefined): FridgeMeal | null {
  if (!meal) return null
  if (meal.slot.isFree || !meal.defaultOption) return { text: FREE_MEAL_TEXT, free: true }
  return { text: meal.defaultOption.name, free: false }
}

const NAME_LIST = new Intl.ListFormat('es-ES', { type: 'conjunction' })

// Almuerzo y cena de cada día; los días sin ninguna de las dos no dan fila.
export function buildFridgeSheet({ days, diets }: { days: PlanDay[]; diets: Pick<Diet, 'id' | 'name'>[] }): FridgeSheet {
  const used = new Set<string>()
  const rows = days.flatMap((day) => {
    const lunch = day.meals.find((meal) => meal.meal === 'lunch')
    const dinner = day.meals.find((meal) => meal.meal === 'dinner')
    if (!lunch && !dinner) return []
    for (const meal of [lunch, dinner]) if (meal) used.add(meal.diet.id)
    return [{ date: day.date, lunch: fridgeMeal(lunch), dinner: fridgeMeal(dinner) }]
  })
  // El orden de `used` es el de la semana: la que acaba va antes que la que empieza.
  const names = [...used].flatMap((id) => diets.find((diet) => diet.id === id)?.name ?? [])
  return { days: rows, dietNames: NAME_LIST.format(names) }
}

const LONG_FORMAT = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const longDay = (iso: string) => LONG_FORMAT.format(new Date(`${iso}T00:00:00Z`))

// Los dos extremos de la semana; el mes del lunes solo se dice si no es el del domingo.
function weekEnds(monday: string): [string, string] {
  const sunday = addDays(monday, 6)
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7)
  return [sameMonth ? String(Number(monday.slice(8))) : longDay(monday), longDay(sunday)]
}

// «Semana del 14 al 20 de diciembre».
export function fridgeWeekTitle(monday: string): string {
  const [from, to] = weekEnds(monday)
  return `Semana del ${from} al ${to}`
}

// «Del lunes 14 al domingo 20 de diciembre».
export function fridgeSheetRange(monday: string): string {
  const [from, to] = weekEnds(monday)
  return `Del lunes ${from} al domingo ${to}`
}

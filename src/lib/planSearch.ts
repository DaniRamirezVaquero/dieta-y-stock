import { addDays } from '@/lib/dates'
import { buildDayView, type DayView } from '@/lib/dayView'
import { buildRows, effectiveLineDate, type FoodUseRow } from '@/lib/foodUses'
import type { Food } from '@/lib/foods'
import { computeNeeds, type NeedLine } from '@/lib/shoppingNeeds'
import type { ShoppingStatic } from '@/lib/shoppingWeek'
import type { StockItem } from '@/lib/stock'
import { preparedByDish } from '@/lib/stockView'
import { matchesQuery } from '@/lib/text'

// «Buscar en el plan» (issue 359): en qué comidas de una semana sale cada alimento. Puro.

export type SearchFood = {
  food: Food
  // Lo que queda por comer esa semana (cuenta) y lo de días ya pasados (no cuenta).
  rows: FoodUseRow[]
  past: FoodUseRow[]
}

const datesFrom = (start: string, end: string): string[] => {
  const dates: string[] = []
  for (let date = start; date <= end; date = addDays(date, 1)) dates.push(date)
  return dates
}

// Los alimentos que salen en la semana que empieza en `monday`.
export function weekFoods(statics: ShoppingStatic, stock: StockItem[], monday: string, today: string): SearchFood[] {
  const sunday = addDays(monday, 6)
  const foods = new Map(statics.data.foods.map((food) => [food.id, food]))
  const inWeek = (line: NeedLine) => effectiveLineDate(line) >= monday && effectiveLineDate(line) <= sunday

  // De hoy en adelante, como la compra: lo de antes de la semana consume primero lo preparado.
  const days = [...(statics.before ?? []), ...statics.views, ...(statics.after ?? [])]
  const pendingDays = days.filter((day) => day.date >= today)
  const pending = computeNeeds({ days: pendingDays, batches: statics.data.plan.batches, prepared: preparedByDish(stock), today }).lines.filter(inWeek)

  // Lo ya pasado de la semana, solo para enseñarlo apagado.
  const pastDays: Array<{ date: string; view: DayView }> =
    monday < today
      ? datesFrom(monday, sunday < today ? sunday : addDays(today, -1)).map((date) => ({ date, view: buildDayView(statics.data, date) }))
      : []
  const past =
    pastDays.length === 0
      ? []
      : computeNeeds({ days: pastDays, batches: statics.data.plan.batches, prepared: new Map(), today: monday }).lines.filter(
          (line) => inWeek(line) && effectiveLineDate(line) < today,
        )

  const ids = new Set([...pending, ...past].map((line) => line.foodId))
  return [...ids].flatMap((foodId) => {
    const food = foods.get(foodId)
    if (!food || food.household) return []
    const rows = buildRows(
      pending.filter((line) => line.foodId === foodId),
      pendingDays,
      foods,
      today,
    )
    const gone = buildRows(
      past.filter((line) => line.foodId === foodId),
      pastDays,
      foods,
      today,
    )
    return rows.length + gone.length === 0 ? [] : [{ food, rows, past: gone }]
  })
}

// Búsqueda por palabras y sin acentos (como `SearchSelect`), por nombre de alimento.
export function searchWeek(foods: readonly SearchFood[], query: string): SearchFood[] {
  if (query.trim() === '') return []
  return foods.filter((entry) => matchesQuery(entry.food.name, query)).sort((a, b) => b.rows.length - a.rows.length || a.food.name.localeCompare(b.food.name, 'es'))
}

// Antes de escribir: lo que queda por comer, de más comidas a menos.
export function pendingFoods(foods: readonly SearchFood[]): SearchFood[] {
  return foods.filter((entry) => entry.rows.length > 0).sort((a, b) => b.rows.length - a.rows.length || a.food.name.localeCompare(b.food.name, 'es'))
}

export const mealCount = (rows: ReadonlyArray<Pick<FoodUseRow, 'date' | 'meal'>>): number =>
  new Set(rows.map((row) => `${row.date}|${row.meal}`)).size

export const gramsOf = (rows: readonly FoodUseRow[]): number => rows.reduce((sum, row) => sum + (row.total ?? 0), 0)

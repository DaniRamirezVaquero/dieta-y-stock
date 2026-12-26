import { DROPPED_OPTION_ID, type LightMeal } from '@/lib/compensationApply'
import type { CompensatedMeal, Compensation } from '@/lib/compensation'
import { mealWithArticle, MEAL_LABEL, type MealType } from '@/lib/dietLabels'
import type { DayPerson, DayView } from '@/lib/dayView'
import type { Catalog } from '@/lib/dayPortions'
import { mealTimeOf, type MealTimes } from '@/lib/mealSchedule'
import { hasLog, needsConfirmation } from '@/lib/pendingMeals'
import type { MealConfirmation } from '@/lib/mealLogs'

// Textos y preguntas de pantalla sobre el aligerado de un día (issue 108). Puro.

// La merienda quitada para esta persona.
export const isDropped = (person: DayPerson, meal: MealType): boolean =>
  person.menu.find((item) => item.meal === meal)?.option?.id === DROPPED_OPTION_ID

// Quitada y sin nada más en ella (batido o añadidos): no hay nada que confirmarle.
export const eatsNothing = (person: DayPerson, meal: MealType): boolean =>
  isDropped(person, meal) && person.portions?.shake?.meal !== meal && !person.additions.some((item) => item.meal === meal)

// «Merienda · 18:00».
export const mealHeading = (meal: MealType, times: MealTimes, date: string): string =>
  `${MEAL_LABEL[meal]} · ${mealTimeOf(times, meal, date).replace(/^0/, '')}`

// La primera comida que a esa persona le queda por hacer en casa: encima de ella va el aviso.
export function firstPendingMeal(view: DayView, person: DayPerson, confirmations: MealConfirmation[], date: string): MealType | null {
  const entry = person.menu.find(
    (item) =>
      needsConfirmation(item) && !person.awayMeals.includes(item.meal) && !hasLog(confirmations, date, item.meal, person.member.userId),
  )
  return view.menu.find((item) => item.meal === entry?.meal)?.meal ?? null
}

// Una cantidad de una línea en la unidad de su alimento: gramos o unidades de ración.
export function lineUnits(catalog: Catalog, foodId: string, grams: number): { units: number | null; unitName: string | null } {
  const food = catalog.foods.get(foodId)
  const unit = food?.units.find((item) => item.id === food.portionUnitId)
  return unit ? { units: grams / unit.grams, unitName: unit.name } : { units: null, unitName: null }
}

const list = (items: string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`)

function reducedText(meals: CompensatedMeal[], catalog: Catalog): string {
  const where = list(meals.map((item) => mealWithArticle(item.meal)))
  const foods = new Set(meals.flatMap((item) => item.lines.map((line) => line.foodId)))
  const only = meals.length === 1 && foods.size === 1 ? catalog.foods.get([...foods][0])?.name.toLowerCase() : undefined
  return `con menos ${only ?? 'cantidad'} en ${where}`
}

// «Sin merienda y con menos arroz en la cena», sin punto final.
export function lightenedSummary(compensation: Compensation, catalog: Catalog): string {
  const dropped = compensation.meals.filter((item) => item.dropped)
  const reduced = compensation.meals.filter((item) => !item.dropped && !item.light)
  const parts = [
    ...(dropped.length > 0 ? [`sin ${list(dropped.map((item) => MEAL_LABEL[item.meal].toLowerCase()))}`] : []),
    ...(reduced.length > 0 ? [reducedText(reduced, catalog)] : []),
    ...(compensation.meals.some((item) => item.light) ? ['con cena ligera'] : []),
  ]
  const text = parts.join(' y ')
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}

// Las cantidades de partida de una comida aligerada de quien mira, por «ingrediente:alimento».
export function fromGramsOf(compensation: Compensation | null | undefined, meal: MealType): Map<string, number> {
  const lines = compensation?.meals.find((item) => item.meal === meal)?.lines ?? []
  return new Map(lines.map((line) => [lineKeyOf(line), line.fromGrams]))
}

export const lineKeyOf = (line: Pick<LightMeal['lines'][number], 'ingredientId' | 'foodId'>): string =>
  `${line.ingredientId}:${line.foodId}`

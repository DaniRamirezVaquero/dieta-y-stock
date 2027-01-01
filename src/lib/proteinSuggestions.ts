import { blockOptions } from '@/lib/dayMenu'
import { DROPPED_OPTION_ID } from '@/lib/compensationApply'
import type { DayPerson, DayView } from '@/lib/dayView'
import { fixedLines } from '@/lib/dayPortions'
import type { MealType } from '@/lib/dietLabels'
import { MEAL_ORDER } from '@/lib/dietLabels'
import type { MealConfirmation } from '@/lib/mealLogs'
import { plannedMealMacros } from '@/lib/mealIntake'
import { hasLog } from '@/lib/pendingMeals'
import { macrosOfGrams } from '@/lib/nutrition'
import { isProteinSource } from '@/lib/proteinSource'

export const PROTEIN_RICH_MIN_G = 12
export const SUGGESTION_MAX = 2
export const SUGGESTION_GRAMS = { min: 20, max: 50, step: 10 } as const
export const SUGGESTION_MAX_UNITS = 2

export type ProteinSuggestion = {
  meal: MealType
  foodId: string
  foodName: string
  grams: number
  units: number | null
  unitName: string | null
  proteinG: number
}
export type SuggestionResult =
  | { kind: 'ok'; suggestions: ProteinSuggestion[] }
  | { kind: 'no_meal' }
  | { kind: 'no_food' }

const CANDIDATE_MEALS: MealType[] = ['breakfast', 'mid_morning', 'snack']
const COLLATOR = new Intl.Collator('es')

export function proteinSuggestions(
  view: DayView,
  person: DayPerson,
  confirmations: MealConfirmation[],
  date: string,
  missingG: number,
): SuggestionResult {
  // Si al aligerar ha desaparecido una comida, la cena también vale aunque lleve principales (issue 108).
  const dropped = (meal: MealType) => person.menu.find((item) => item.meal === meal)?.option?.id === DROPPED_OPTION_ID
  const snackDropped = dropped('snack')
  const meals = MEAL_ORDER.filter((meal) => {
    const dinner = snackDropped && meal === 'dinner'
    if (!(CANDIDATE_MEALS.includes(meal) || dinner) || dropped(meal) || person.awayMeals.includes(meal) || hasLog(confirmations, date, meal, person.member.userId)) return false
    const entry = person.menu.find((item) => item.meal === meal)
    return Boolean(entry?.option && !entry.isFree && (dinner || (person.portions?.meals[meal]?.mains.length ?? 0) === 0))
  })
  if (meals.length === 0) return { kind: 'no_meal' }
  if (missingG <= 0) return { kind: 'ok', suggestions: [] }

  const planned = new Map(meals.map((meal) => [meal, plannedMealMacros(person, meal, person.menu)?.protein ?? Number.POSITIVE_INFINITY]))
  const ownMeals = new Map<string, MealType[]>()
  const dietMeals = new Map<string, MealType[]>()
  for (const meal of meals) {
    const entry = person.menu.find((item) => item.meal === meal)
    if (!entry?.option) continue
    for (const line of fixedLines(entry, view.catalog)) {
      ownMeals.set(line.foodId, [...(ownMeals.get(line.foodId) ?? []), meal])
    }
    for (const option of blockOptions(entry.slot.options)) {
      for (const item of option.items) {
        const ids = item.foodId ? [item.foodId] : item.dishId ? (view.catalog.dishes.get(item.dishId)?.ingredients ?? []).map((ingredient) => ingredient.foodId) : []
        for (const id of ids) dietMeals.set(id, [...(dietMeals.get(id) ?? []), meal])
      }
    }
  }
  const home = (foodId: string) => view.stock.some((item) => item.foodId === foodId && item.quantity > 0) || view.presence.get(foodId)?.inStock === true
  const chooseMeal = (choices: MealType[]) => [...new Set(choices)].sort((a, b) => (planned.get(a) ?? Infinity) - (planned.get(b) ?? Infinity) || MEAL_ORDER.indexOf(a) - MEAL_ORDER.indexOf(b))[0]
  const foods = [...view.catalog.foods.values()].filter((food) =>
    food.protein >= PROTEIN_RICH_MIN_G && isProteinSource(food) && !food.isStaple && food.id !== person.profile?.shakeFoodId && !person.exclusions?.own.has(food.id) &&
    (home(food.id) || ownMeals.has(food.id)),
  ).map((food) => {
    const ownMeal = ownMeals.has(food.id)
    const dietMeal = dietMeals.has(food.id)
    const meal = chooseMeal(ownMeals.get(food.id) ?? dietMeals.get(food.id) ?? meals)
    return { food, meal, group: ownMeal ? 0 : dietMeal ? 1 : 2 }
  }).sort((a, b) => a.group - b.group || b.food.protein - a.food.protein || COLLATOR.compare(a.food.name, b.food.name))
  if (foods.length === 0) return { kind: 'no_food' }

  const suggestions: ProteinSuggestion[] = []
  let remaining = missingG
  for (const { food, meal } of foods) {
    if (suggestions.length >= SUGGESTION_MAX || remaining <= 0) break
    const unit = food.units.find((item) => item.id === food.portionUnitId)
    let grams: number
    let units: number | null = null
    let unitName: string | null = null
    if (unit) {
      units = Math.min(SUGGESTION_MAX_UNITS, Math.max(1, Math.ceil(remaining / (food.protein * unit.grams / 100))))
      grams = units * unit.grams
      unitName = unit.name
    } else {
      grams = Math.min(SUGGESTION_GRAMS.max, Math.max(SUGGESTION_GRAMS.min, Math.ceil(remaining / (food.protein / 100) / SUGGESTION_GRAMS.step) * SUGGESTION_GRAMS.step))
    }
    const proteinG = macrosOfGrams(food, grams).protein
    suggestions.push({ meal, foodId: food.id, foodName: food.name, grams, units, unitName, proteinG })
    remaining -= proteinG
  }
  return { kind: 'ok', suggestions }
}

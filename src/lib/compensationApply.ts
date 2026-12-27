import type { Compensation, CompensatedMeal, CompensationLine } from '@/lib/compensation'
import { cutLines } from '@/lib/compensationLines'
import type { MenuEntry } from '@/lib/dayMenu'
import type { DayPortions, MealPortion } from '@/lib/dayPortions'
import type { DayPerson, DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { addMacros, macrosOfGrams, scaleMacros, ZERO_MACROS, type Macros } from '@/lib/nutrition'

// El día con una compensación aceptada puesta encima: de aquí en adelante, Hoy, la olla, la confirmación y la compra
// leen los gramos aligerados sin saber nada de ella.

export const DROPPED_OPTION_ID = 'dropped-by-compensation'

// La cena ligera (issue 169): lo que se cena en lugar de la opción del plan.
export type LightItem = { foodId: string; grams: number; units: number | null }
export type LightDinner = { name: string; items: LightItem[] }
export const LIGHT_DINNER_OPTION = 'light-dinner'

// Lo mínimo para aplicar un aligerado: es también todo lo que se ve del de la otra persona (sin cifras ni motivo).
export type LightMeal = Pick<CompensatedMeal, 'meal' | 'optionId' | 'dropped'> & {
  lines: Pick<CompensationLine, 'ingredientId' | 'foodId' | 'grams' | 'units'>[]
  light?: LightDinner | null
}
export type Lightening = { userId: string; date: string; meals: LightMeal[] }

type Applied = { portion: MealPortion; entry: MenuEntry }

// La merienda quitada: una opción vacía (sin platos ni fijos) y, como porción, solo su batido.
function dropMeal(person: DayPerson, view: DayView, entry: MenuEntry, portion: MealPortion): Applied {
  const shake = person.portions?.shake
  const food = shake?.meal === entry.meal ? view.catalog.foods.get(shake.foodId) : undefined
  const macros = food && shake ? macrosOfGrams(food, shake.grams) : ZERO_MACROS
  const option = entry.option && { ...entry.option, id: DROPPED_OPTION_ID, name: 'Sin merienda', description: null, items: [], itemGroups: [], base: undefined }
  return { portion: { ...portion, mains: [], macros }, entry: { ...entry, option, dishes: undefined } }
}

// La cena sustituida: una opción con lo que se cena. Lo que no es un básico va como principal (sale del stock y se
// puede corregir al confirmar); un básico solo cuenta, como en cualquier plato.
function substituteMeal(person: DayPerson, view: DayView, entry: MenuEntry, light: LightDinner): Applied {
  const items = light.items.flatMap((item) => {
    const food = view.catalog.foods.get(item.foodId)
    return food ? [{ ...item, food, role: food.category === 'carb' ? ('main_carb' as const) : ('main_protein' as const) }] : []
  })
  const mains = items
    .filter((item) => !item.food.isStaple)
    .map(({ food, grams, units, role }) => ({
      // La clave de un alimento suelto: quien traduce lo confirmado ya la conoce.
      ingredientId: `loose:${food.id}`,
      foodId: food.id,
      foodName: food.name,
      role,
      grams,
      units,
      unitName: units === null ? null : (food.units.find((unit) => unit.id === food.portionUnitId)?.name ?? null),
      loose: true,
    }))
  const shake = person.portions?.shake
  const whey = shake?.meal === entry.meal ? view.catalog.foods.get(shake.foodId) : undefined
  const eaten = items.reduce((sum, item) => addMacros(sum, macrosOfGrams(item.food, item.grams)), ZERO_MACROS)
  const macros = whey && shake ? addMacros(eaten, macrosOfGrams(whey, shake.grams)) : eaten
  const option = entry.option && {
    ...entry.option,
    id: `${LIGHT_DINNER_OPTION}:${person.member.userId}`,
    ownOptionId: undefined,
    name: light.name,
    description: null,
    items: items.map(({ food, grams, role }) => ({
      id: `loose:${food.id}`,
      dishId: null,
      foodId: food.id,
      name: food.name,
      amount: grams,
      unitName: null,
      unitGrams: null,
      ...(food.isStaple ? {} : { mainRole: role }),
    })),
    itemGroups: [],
    // Sin `base` ni `dishes`: no es la opción de la dieta, así que no hay «Sin …» que contar.
    base: undefined,
  }
  return { portion: { meal: entry.meal, mains, macros }, entry: { ...entry, option, dishes: undefined } }
}

// Nunca agranda: una línea que ya está por debajo de lo aceptado se queda como está.
function lightenMeal(view: DayView, entry: MenuEntry, portion: MealPortion, meal: LightMeal): Applied {
  const stored = new Map(meal.lines.map((line) => [`${line.ingredientId}:${line.foodId}`, line]))
  const delta = cutLines(entry, portion, view.catalog).reduce((sum, line) => {
    const next = stored.get(`${line.ingredientId}:${line.foodId}`)
    return next && next.grams < line.grams ? addMacros(sum, macrosOfGrams(line.food, next.grams - line.grams)) : sum
  }, ZERO_MACROS)
  const mains = portion.mains.map((main) => {
    const next = stored.get(`${main.ingredientId}:${main.foodId}`)
    return next && next.grams < main.grams ? { ...main, grams: next.grams, units: next.units } : main
  })
  return { portion: { ...portion, mains, macros: addMacros(portion.macros, delta) }, entry }
}

export function applyToPerson(view: DayView, person: DayPerson, compensation: Lightening): DayPerson {
  const { portions } = person
  if (!portions) return person
  const meals: DayPortions['meals'] = { ...portions.meals }
  let menu = person.menu
  let planned: Macros = portions.planned
  const lightened: MealType[] = []
  const substituted: MealType[] = []
  for (const meal of compensation.meals) {
    const entry = menu.find((item) => item.meal === meal.meal)
    const portion = meals[meal.meal]
    if (!portion || !entry?.option || entry.option.id !== meal.optionId) continue
    const applied = meal.dropped
      ? dropMeal(person, view, entry, portion)
      : meal.light
        ? substituteMeal(person, view, entry, meal.light)
        : lightenMeal(view, entry, portion, meal)
    if (meal.light) substituted.push(meal.meal)
    meals[meal.meal] = applied.portion
    menu = menu.map((item) => (item === entry ? applied.entry : item))
    lightened.push(meal.meal)
    planned = addMacros(planned, addMacros(applied.portion.macros, scaleMacros(portion.macros, -1)))
  }
  if (lightened.length === 0) return person
  return {
    ...person,
    menu,
    portions: { ...portions, meals, planned },
    lightened,
    ...(substituted.length > 0 ? { substituted } : {}),
  }
}

// Solo cambia la persona de la compensación y solo en su fecha (`date` es la del día de `view`).
export function applyCompensation(view: DayView, date: string, compensation: Lightening | null): DayView {
  if (!compensation || compensation.date !== date) return view
  return {
    ...view,
    people: view.people.map((person) =>
      person.member.userId === compensation.userId ? applyToPerson(view, person, compensation) : person,
    ),
  }
}

// Deshacer una comida: el resto sigue aligerado. null si no queda ninguna.
export function undoMealCompensation(compensation: Compensation, meal: MealType): Compensation | null {
  const undone = compensation.meals.find((item) => item.meal === meal)
  if (!undone) return compensation
  const meals = compensation.meals.filter((item) => item !== undone)
  if (meals.length === 0) return null
  return { ...compensation, meals, afterKcal: compensation.afterKcal + undone.before.kcal - undone.after.kcal }
}

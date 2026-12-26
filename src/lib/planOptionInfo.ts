import { addDays, mondayOf } from '@/lib/dates'
import { buildDayView, eatingAtHome, type DayView } from '@/lib/dayView'
import { mealWeight } from '@/lib/dayPortions'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { DietOption } from '@/lib/diets'
import { computeNeeds } from '@/lib/shoppingNeeds'
import { availableByFood, preparedByDish, usableStock } from '@/lib/stockView'
import type { DayData } from '@/lib/today'

// Por debajo de esta parte de lo que le toca a la comida, una opción se marca como «muy baja». Sale del objetivo del día
// repartido por el peso de cada comida (el mismo del motor), no de un número por alimento.
export const LOW_SHARE = 0.25

export type OptionMacros = {
  protein: number
  kcal: number
  // Muy por debajo de lo que le toca a esa comida; sigue pudiéndose elegir.
  lowProtein: boolean
  lowKcal: boolean
}

export type OptionStock =
  | { state: 'ok' }
  // `main`: falta algo que escala con el objetivo (la proteína o el carbohidrato principal); si no, solo periféricos.
  | { state: 'missing'; names: string[]; main: boolean }

export type OptionInfo = {
  // Por persona con objetivo; sin entrada (o null) no hay cantidades que enseñar.
  macros: Map<string, OptionMacros | null>
  // null = no se sabe (sin cargar el stock).
  stock: OptionStock | null
}

// El día de `date` como si la casa entera comiera `option` en `meal`: lo demás queda como está en el plan.
function withOption(data: DayData, date: string, meal: MealType, option: DietOption): DayData {
  return {
    ...data,
    confirmations: [],
    plan: {
      ...data.plan,
      choices: [...data.plan.choices.filter((item) => !(item.date === date && item.meal === meal)), { date, meal, optionId: option.id }],
      personChoices: data.plan.personChoices.filter((item) => !(item.date === date && item.meal === meal)),
    },
  }
}

// Cantidades de la ración de cada persona con objetivo y si hay en casa lo que pide. Reutiliza el motor del día
// (`buildDayView`) y la necesidad de la lista de la compra (`computeNeeds`): no hay cálculo paralelo. «Hay en casa»
// cuenta como la lista: sin lo abierto y caducado y sin lo que gastan las comidas de antes (`earlier`: los días desde
// hoy hasta la víspera).
export function optionInfo(
  data: DayData,
  date: string,
  meal: MealType,
  option: DietOption,
  today: string,
  earlier: Array<{ date: string; view: DayView }> = [],
): OptionInfo {
  const view = buildDayView(withOption(data, date, meal, option), date)
  const dayMeals = view.menu.filter((entry) => !entry.isFree).map((entry) => entry.meal)

  const macros = new Map<string, OptionMacros | null>()
  for (const person of view.people) {
    const home = eatingAtHome(view, person, meal)
    const portion = home.portions?.meals[meal]
    if (!home.portions || !home.profile || !portion || portion.replacedByShake) {
      macros.set(person.member.userId, null)
      continue
    }
    const lunchShare = home.profile.lunchSharePct
    const total = dayMeals.reduce((sum, item) => sum + mealWeight(item, lunchShare), 0)
    const share = total > 0 ? mealWeight(meal, lunchShare) / total : 0
    const target = home.portions.target
    macros.set(person.member.userId, {
      protein: portion.macros.protein,
      kcal: portion.macros.kcal,
      lowProtein: portion.macros.protein < target.protein * share * LOW_SHARE,
      lowKcal: portion.macros.kcal < target.kcal * share * LOW_SHARE,
    })
  }

  // Las comidas de antes, las de este día incluidas, gastan primero lo preparado y lo de casa.
  const previousMeals = { ...view, menu: view.menu.filter((entry) => MEAL_ORDER.indexOf(entry.meal) < MEAL_ORDER.indexOf(meal)) }
  const used = computeNeeds({
    days: date < today ? [] : [...earlier, { date, view: previousMeals }],
    batches: data.plan.batches,
    prepared: preparedByDish(data.stock),
    today,
  })
  const thisMeal = { ...view, menu: view.menu.filter((entry) => entry.meal === meal), extraMeals: [] }
  const { needs } = computeNeeds({
    days: [{ date, view: thisMeal }],
    batches: data.plan.batches,
    prepared: used.preparedLeft,
    today,
  })
  const available = availableByFood(usableStock(data.stock, view.catalog.foods, today))
  const missing: Array<{ name: string; main: boolean }> = []
  for (const [foodId, need] of needs) {
    const food = view.catalog.foods.get(foodId)
    const grams = need.uses.filter((use) => use.date === date && use.meal === meal).reduce((sum, use) => sum + use.grams, 0)
    if (!food || grams <= 0) continue
    const left = Math.max(0, (available.get(foodId) ?? 0) - (used.needs.get(foodId)?.grams ?? 0))
    const have = food.stockMode === 'presence' ? (data.presence.get(foodId)?.inStock ? Infinity : 0) : left
    if (have + 0.5 < grams) missing.push({ name: food.name, main: need.scalableGrams > 0 })
  }
  missing.sort((a, b) => Number(b.main) - Number(a.main) || a.name.localeCompare(b.name, 'es'))
  const stock: OptionStock =
    missing.length === 0 ? { state: 'ok' } : { state: 'missing', names: missing.map((item) => item.name), main: missing.some((item) => item.main) }
  return { macros, stock }
}

// Una entrada por opción de cada comida del día (las libres no tienen).
export function dayOptionInfo(
  data: DayData,
  date: string,
  meals: Array<{ meal: MealType; options: DietOption[] }>,
  today: string,
  // De dónde salen los días entre hoy y `date` cuando no están en `data` (una semana que aún no ha empezado).
  current: DayData | null = null,
): Map<string, OptionInfo> {
  const earlier: Array<{ date: string; view: DayView }> = []
  for (let day = today; day < date; day = addDays(day, 1)) {
    const source = current && day < mondayOf(date) ? current : data
    earlier.push({ date: day, view: buildDayView(source, day) })
  }
  const result = new Map<string, OptionInfo>()
  for (const { meal, options } of meals) {
    if (!MEAL_ORDER.includes(meal)) continue
    for (const option of options) result.set(`${meal}|${option.id}`, optionInfo(data, date, meal, option, today, earlier))
  }
  return result
}

const gramsText = (value: number) => `${Math.round(value)}`

// «32 g proteína · 410 kcal».
export function macrosText(macros: Pick<OptionMacros, 'protein' | 'kcal'>): string {
  return `${gramsText(macros.protein)} g proteína · ${gramsText(macros.kcal)} kcal`
}

// «hay en casa» / «falta pollo» / «falta pollo y 2 más».
export function stockText(stock: OptionStock): string {
  if (stock.state === 'ok') return 'hay en casa'
  const [first, ...rest] = stock.names
  return rest.length === 0 ? `falta ${first}` : `falta ${first} y ${rest.length} más`
}

// Aviso corto de lo que queda muy por debajo de lo que le toca a la comida; null si está en rango.
export function lowText(macros: OptionMacros): string | null {
  if (macros.lowProtein && macros.lowKcal) return 'muy baja en proteína y kcal'
  if (macros.lowProtein) return 'muy baja en proteína'
  if (macros.lowKcal) return 'muy pocas kcal'
  return null
}

import { buildDayView, eatingAtHome } from '@/lib/dayView'
import { mealWeight } from '@/lib/dayPortions'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { DietOption } from '@/lib/diets'
import type { PlanDay } from '@/lib/planResolve'
import { computeNeeds } from '@/lib/shoppingNeeds'
import { availableByFood, preparedByDish } from '@/lib/stockView'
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
// (`buildDayView`) y la necesidad de la lista de la compra (`computeNeeds`): no hay cálculo paralelo.
export function optionInfo(
  data: DayData,
  date: string,
  meal: MealType,
  option: DietOption,
  today: string,
  { stock: withStock = true }: { stock?: boolean } = {},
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

  if (!withStock) return { macros, stock: null }

  const { needs } = computeNeeds({
    days: [{ date, view }],
    batches: data.plan.batches,
    prepared: preparedByDish(data.stock),
    today,
  })
  const available = availableByFood(data.stock)
  const missing: Array<{ name: string; main: boolean }> = []
  for (const [foodId, need] of needs) {
    const food = view.catalog.foods.get(foodId)
    const grams = need.uses.filter((use) => use.date === date && use.meal === meal).reduce((sum, use) => sum + use.grams, 0)
    if (!food || grams <= 0) continue
    const have = food.stockMode === 'presence' ? (data.presence.get(foodId)?.inStock ? Infinity : 0) : (available.get(foodId) ?? 0)
    if (have + 0.5 < grams) missing.push({ name: food.name, main: need.scalableGrams > 0 })
  }
  missing.sort((a, b) => Number(b.main) - Number(a.main) || a.name.localeCompare(b.name, 'es'))
  const stock: OptionStock =
    missing.length === 0 ? { state: 'ok' } : { state: 'missing', names: missing.map((item) => item.name), main: missing.some((item) => item.main) }
  return { macros, stock }
}

// Una entrada por opción de cada comida del día (las libres no tienen).
export function dayOptionInfo(data: DayData, date: string, meals: Array<{ meal: MealType; options: DietOption[] }>, today: string): Map<string, OptionInfo> {
  const result = new Map<string, OptionInfo>()
  for (const { meal, options } of meals) {
    if (!MEAL_ORDER.includes(meal)) continue
    for (const option of options) result.set(`${meal}|${option.id}`, optionInfo(data, date, meal, option, today))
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

export type MealAnomaly = { date: string; meal: MealType; text: string }

// Las comidas planificadas de hoy en adelante cuya opción elegida queda muy por debajo de lo que le toca a la comida
// para alguien que la come en casa (la misma regla que el aviso de cada opción). Solo mira cantidades, no el stock.
export function weekAnomalies(data: DayData, days: PlanDay[], today: string): MealAnomaly[] {
  return days.flatMap((day) =>
    day.date < today
      ? []
      : day.meals.flatMap((planned): MealAnomaly[] => {
          if (planned.slot.isFree || !planned.option) return []
          const info = optionInfo(data, day.date, planned.meal, planned.option, today, { stock: false })
          for (const [userId, macros] of info.macros) {
            if (!macros || planned.awayUserIds.includes(userId)) continue
            const text = lowText(macros)
            if (text) return [{ date: day.date, meal: planned.meal, text }]
          }
          return []
        }),
  )
}

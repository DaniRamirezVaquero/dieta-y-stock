import { coversNeed } from '@/lib/presenceAge'
import { addDays, mondayOf } from '@/lib/dates'
import { buildDayView, eatingAtHome, type DayView } from '@/lib/dayView'
import { mealWeight } from '@/lib/dayPortions'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { DietOption } from '@/lib/diets'
import { computeNeeds, type FoodNeed } from '@/lib/shoppingNeeds'
import { availableByFood, preparedByDish, usableStock } from '@/lib/stockView'
import type { DayData } from '@/lib/today'

// Por debajo de esta parte de lo que le toca a la comida, una opción se marca como «muy baja». Sale del objetivo del día
// repartido por el peso de cada comida (el mismo del motor), no de un número por alimento.
export const LOW_SHARE = 0.25

// La holgura del 10 % de `private.missing_items` (SQL): deben coincidir.
const ENOUGH_SHARE = 0.9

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
  // `shortG`: cuánto falta del primero de `names`, solo si en casa hay algo pero no llega.
  | { state: 'missing'; names: string[]; main: boolean; shortG?: number }
  // No llega, pero hay al menos `ENOUGH_SHARE`: el aviso de «Falta comprar» no salta y aquí se dice sin alarma.
  | { state: 'near'; names: string[]; shortG: number }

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
    // Las demás comidas ya apuntadas siguen contando: lo suyo ya salió del stock y no se vuelve a restar.
    confirmations: data.confirmations.filter((item) => !(item.date === date && item.meal === meal)),
    plan: {
      ...data.plan,
      choices: [
        ...data.plan.choices.filter((item) => !(item.date === date && item.meal === meal)),
        { date, meal, optionId: option.id, ...(option.broughtFrom ? { fromDate: option.broughtFrom } : {}) },
      ],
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

  // Lo que pide esta comida = lo de hoy hasta ella menos lo de antes: así la olla de una tanda, o un plato preparado,
  // se cuentan una sola vez.
  const upTo = (includesThis: boolean) => {
    const last = MEAL_ORDER.indexOf(meal) - (includesThis ? 0 : 1)
    return { ...view, menu: view.menu.filter((entry) => MEAL_ORDER.indexOf(entry.meal) <= last) }
  }
  const needsOf = (days: Array<{ date: string; view: DayView }>) =>
    computeNeeds({ days, batches: data.plan.batches, prepared: preparedByDish(data.stock), today, from: date < today ? date : today }).needs
  const used = date < today ? new Map<string, FoodNeed>() : needsOf([...earlier, { date, view: upTo(false) }])
  const needs = date < today ? needsOf([{ date, view: upTo(true) }]) : needsOf([...earlier, { date, view: upTo(true) }])
  const available = availableByFood(usableStock(data.stock, view.catalog.foods, today))
  const missing: Array<{ name: string; main: boolean; shortG?: number }> = []
  const near: Array<{ name: string; shortG: number }> = []
  for (const [foodId, need] of needs) {
    const food = view.catalog.foods.get(foodId)
    const before = used.get(foodId)
    const grams = need.grams - (before?.grams ?? 0)
    if (!food || grams <= 0) continue
    const left = Math.max(0, (available.get(foodId) ?? 0) - (before?.grams ?? 0))
    const have = food.stockMode === 'presence' ? (coversNeed(food, data.presence.get(foodId), today) ? Infinity : 0) : left
    if (have + 0.5 < grams) {
      const shortG = food.stockMode !== 'presence' && have > 0 ? Math.ceil(grams - have) : undefined
      // Como el servidor, la holgura se mide sobre todo lo que se necesita hasta esta comida, no solo sobre ella.
      if (shortG !== undefined && (available.get(foodId) ?? 0) >= ENOUGH_SHARE * need.grams) near.push({ name: food.name, shortG })
      else missing.push({ name: food.name, main: need.scalableGrams - (before?.scalableGrams ?? 0) > 0, shortG })
    }
  }
  return { macros, stock: optionStock(missing, near) }
}

// Lo que falta de verdad manda; lo que casi llega solo se dice si no falta nada más.
function optionStock(missing: Array<{ name: string; main: boolean; shortG?: number }>, near: Array<{ name: string; shortG: number }>): OptionStock {
  if (missing.length > 0) {
    missing.sort((a, b) => Number(b.main) - Number(a.main) || a.name.localeCompare(b.name, 'es'))
    const { shortG } = missing[0]
    return { state: 'missing', names: missing.map((item) => item.name), main: missing.some((item) => item.main), ...(shortG ? { shortG } : {}) }
  }
  if (near.length === 0) return { state: 'ok' }
  near.sort((a, b) => a.name.localeCompare(b.name, 'es'))
  return { state: 'near', names: near.map((item) => item.name), shortG: near[0].shortG }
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
  // Las tandas de la semana en curso también cuentan al mirar una futura.
  const known = new Set(data.plan.batches.map((batch) => batch.id))
  const batches = [...data.plan.batches, ...(current?.plan.batches.filter((batch) => !known.has(batch.id)) ?? [])]
  const viewed: DayData = { ...data, plan: { ...data.plan, batches } }
  const result = new Map<string, OptionInfo>()
  for (const { meal, options } of meals) {
    if (!MEAL_ORDER.includes(meal)) continue
    for (const option of options) result.set(`${meal}|${option.id}`, optionInfo(viewed, date, meal, option, today, earlier))
  }
  return result
}

const gramsText = (value: number) => `${Math.round(value)}`

// «32 g proteína · 410 kcal».
export function macrosText(macros: Pick<OptionMacros, 'protein' | 'kcal'>): string {
  return `${gramsText(macros.protein)} g proteína · ${gramsText(macros.kcal)} kcal`
}

// «hay en casa» / «falta pollo» / «falta pollo (30 g)» / «falta pollo y 2 más» / «casi: faltan 30 g de pollo».
export function stockText(stock: OptionStock): string {
  if (stock.state === 'ok') return 'hay en casa'
  const [first, ...rest] = stock.names
  // A media frase: «falta manzana», no «falta Manzana».
  const name = first.charAt(0).toLowerCase() + first.slice(1)
  const more = rest.length === 0 ? '' : ` y ${rest.length} más`
  if (stock.state === 'near') {
    const verb = stock.shortG === 1 ? 'falta' : 'faltan'
    return `casi: ${verb} ${stock.shortG} g de ${name}${more}`
  }
  const amount = stock.shortG ? `${name} (${stock.shortG} g)` : name
  return `falta ${amount}${more}`
}

// Aviso corto de lo que queda muy por debajo de lo que le toca a la comida; null si está en rango.
export function lowText(macros: OptionMacros): string | null {
  if (macros.lowProtein && macros.lowKcal) return 'muy baja en proteína y kcal'
  if (macros.lowProtein) return 'muy baja en proteína'
  if (macros.lowKcal) return 'muy pocas kcal'
  return null
}

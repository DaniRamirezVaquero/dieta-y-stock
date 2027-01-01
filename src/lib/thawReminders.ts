import { addDays } from '@/lib/dates'
import type { Catalog } from '@/lib/dayPortions'
import { foodPack, type Pack } from '@/lib/foodPack'
import { coverageOutsideFreezer } from '@/lib/freezerCoverage'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { MealNeed } from '@/lib/mealNeeds'
import { mealTimeOf, type MealTimes } from '@/lib/mealSchedule'
import type { Food } from '@/lib/foods'
import type { StockItem } from '@/lib/stock'
import { thawYieldOf } from '@/lib/thawYield'

// Un corte («en filetes») de un alimento en una comida de ese día, con los gramos de esa comida si se conocen.
export type ThawCut = { prep: string; meal: MealType; grams: number | null }

// Un paquete numerado del congelador que pertenece a esa comida (fase 54): su número, su peso y su corte.
export type ThawPack = { itemId: string; no: number; grams: number; cut: string | null }

// Algo que hay que pasar del congelador a la nevera para una comida.
export type ThawReminder = {
  kind: 'food' | 'dish'
  id: string
  name: string
  date: string
  meal: MealType
  freezerItems: StockItem[]
  // Gramos que faltan fuera del congelador para ese día (no todo lo del día); null si no se saben (platos, o comida
  // sin gramos subidos).
  missingGrams: number | null
  // Paquete del alimento si se conoce (para decir «1 paquete (360 g)»); null en platos.
  pack: Pack | null
  // El alimento (sus unidades deciden si lo que sobra es un resto, issue 420).
  food?: Food
  // Fracción útil al descongelar si el alimento pierde agua (ver `thawYieldOf`); null si pesa igual.
  thawYield?: number | null
  // Cortes del alimento en los platos de ese día (fase 34 A); vacío en platos o sin corte guardado.
  cuts: ThawCut[]
  // Paquetes numerados del congelador etiquetados para esa comida (fase 54), por número; vacío en platos o sin etiquetas.
  packs: ThawPack[]
}

const COLLATOR = new Intl.Collator('es')
const MINUTES_PER_HOUR = 60
// Con menos de esta parte de lo que se come en el congelador no se avisa de descongelar: es un resto, y lo que pide
// hacer algo es el «falta» (#314). La misma regla en SQL: private.thaw_items.
const MIN_FROZEN_SHARE = 0.1

const minutesOf = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * MINUTES_PER_HOUR + minutes
}

// Hoy siempre; mañana solo desde la hora del aviso de la víspera (`thawTime`, HH:MM).
export function thawWindowDates(today: string, now: Date, thawTime: string): string[] {
  const nowMinutes = now.getHours() * MINUTES_PER_HOUR + now.getMinutes()
  return nowMinutes >= minutesOf(thawTime) ? [today, addDays(today, 1)] : [today]
}

function frozenByTarget(stock: StockItem[], idOf: (item: StockItem) => string | null): Map<string, StockItem[]> {
  const frozen = new Map<string, StockItem[]>()
  for (const item of stock) {
    const id = idOf(item)
    if (id === null || item.quantity <= 0 || item.location !== 'freezer') continue
    frozen.set(id, [...(frozen.get(id) ?? []), item])
  }
  return frozen
}

// Lo que piden las comidas de un día: gramos de un alimento o raciones de un plato (una por comensal). null si ninguna
// trae el dato.
function amountOn(needs: MealNeed[], date: string, kind: ThawReminder['kind'], id: string): number | null {
  const amounts = needs
    .filter((need) => need.date === date && (kind === 'food' ? need.foodIds : need.dishIds).includes(id))
    .map((need) => (kind === 'food' ? (need.foodGrams[id] ?? 0) : need.dinerIds.length))
    .filter((amount) => amount > 0)
  return amounts.length === 0 ? null : amounts.reduce((sum, amount) => sum + amount, 0)
}

// Cortes de un alimento ese día: uno por corte y comida, con los gramos de esa comida. Sin corte guardado, nada.
export function cutsOn(needs: MealNeed[], date: string, foodId: string, catalog: Catalog): ThawCut[] {
  const cuts = new Map<string, ThawCut>()
  for (const need of needs.filter((item) => item.date === date && item.foodIds.includes(foodId))) {
    for (const dishId of need.dishIds) {
      const prep = catalog.dishes.get(dishId)?.ingredients.find((item) => item.foodId === foodId)?.prep
      if (!prep) continue
      const key = `${need.meal}|${prep}`
      const grams = need.foodGrams[foodId] ?? 0
      const known = cuts.get(key)
      cuts.set(key, { prep, meal: need.meal, grams: known?.grams != null || grams > 0 ? (known?.grams ?? 0) + grams : null })
    }
  }
  return [...cuts.values()].sort((a, b) => MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal) || COLLATOR.compare(a.prep, b.prep))
}

// Paquetes del congelador etiquetados para esa comida, por número.
function packsFor(frozen: StockItem[], date: string, meal: MealType): ThawPack[] {
  return frozen
    .flatMap((item) =>
      item.pack?.mealDate === date && item.pack.meal === meal ? [{ itemId: item.id, no: item.pack.no, grams: item.quantity, cut: item.pack.cut }] : [],
    )
    .sort((a, b) => a.no - b.no)
}

const byMeal = (a: { date: string; meal: MealType }, b: { date: string; meal: MealType }): number =>
  a.date.localeCompare(b.date) || MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal)

// La misma regla que `claim_due_notifications`: un alimento o plato de la comida se avisa si tiene stock en el
// congelador y lo de fuera no cubre lo que se come hasta ese día dentro de `dates` (lo de hoy gasta de la nevera antes
// que lo de mañana). No se filtra por comensal (el congelador es de la casa).
export function thawReminders(needs: MealNeed[], stock: StockItem[], catalog: Catalog, dates: string[]): ThawReminder[] {
  const foods = frozenByTarget(stock, (item) => item.foodId)
  const dishes = frozenByTarget(stock, (item) => item.dishId)
  const seen = new Set<string>()
  const reminders: ThawReminder[] = []

  // Lo que falta fuera del congelador para ese día (null si no se sabe cuánto), o 'covered'.
  const missingOn = (date: string, kind: ThawReminder['kind'], id: string): number | null | 'covered' => {
    const today = amountOn(needs, date, kind, id)
    const earlier = dates
      .filter((other) => other < date)
      .reduce((sum, other) => sum + (amountOn(needs, other, kind, id) ?? 0), 0)
    const target = kind === 'food' ? { foodId: id } : { dishId: id }
    const { covers, missing } = coverageOutsideFreezer(stock, target, today === null ? null : earlier + today)
    if (covers) return 'covered'
    return today === null ? null : Math.min(today, missing)
  }

  const consider = (kind: ThawReminder['kind'], id: string, name: string | undefined, need: MealNeed, frozen?: StockItem[]) => {
    const key = `${kind}:${id}`
    if (seen.has(key) || name === undefined || !frozen) return
    // Misma regla que claim_due_notifications: ni lo que se usa sin descongelar ni lo de «hay / no hay» avisan.
    const food = kind === 'food' ? catalog.foods.get(id) : undefined
    if (food?.thawNeeded === false || food?.stockMode === 'presence') return
    const needed = kind === 'food' ? amountOn(needs, need.date, kind, id) : null
    if (needed !== null && frozen.reduce((sum, item) => sum + item.quantity, 0) < needed * MIN_FROZEN_SHARE) return
    const missing = missingOn(need.date, kind, id)
    if (missing === 'covered') return
    seen.add(key)
    const isFood = kind === 'food'
    reminders.push({
      kind,
      id,
      name,
      date: need.date,
      meal: need.meal,
      freezerItems: frozen,
      missingGrams: isFood ? missing : null,
      pack: isFood ? foodPack(food) : null,
      food,
      thawYield: isFood ? thawYieldOf(food) : null,
      cuts: isFood ? cutsOn(needs, need.date, id, catalog) : [],
      packs: isFood ? packsFor(frozen, need.date, need.meal) : [],
    })
  }

  for (const need of needs.filter((item) => dates.includes(item.date)).sort(byMeal)) {
    for (const id of need.foodIds) consider('food', id, catalog.foods.get(id)?.name, need, foods.get(id))
    for (const id of need.dishIds) consider('dish', id, catalog.dishes.get(id)?.name, need, dishes.get(id))
  }
  return reminders.sort((a, b) => byMeal(a, b) || COLLATOR.compare(a.name, b.name))
}

type OpenMealsInput = { today: string; now: Date; times: MealTimes; confirmed: MealType[] }

// Descongelar solo sirve para una comida que aún no ha llegado: de HOY se quitan las ya confirmadas y las que
// ya tocaban (su hora ≤ ahora). Mañana no se filtra.
export function upcomingNeeds(needs: MealNeed[], { today, now, times, confirmed }: OpenMealsInput): MealNeed[] {
  const nowMinutes = now.getHours() * MINUTES_PER_HOUR + now.getMinutes()
  return needs.filter(
    (need) =>
      need.date !== today || (!confirmed.includes(need.meal) && minutesOf(mealTimeOf(times, need.meal, today)) > nowMinutes),
  )
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1)

// «Descongela lentejas», «Descongela A y B», «Descongela A y 2 más».
export function thawHeadline(reminders: ThawReminder[]): string {
  const names = reminders.map((reminder) => lowerFirst(reminder.name))
  if (names.length <= 2) return `Descongela ${names.join(' y ')}`
  return `Descongela ${names[0]} y ${names.length - 1} más`
}

// La misma fila de «Descongelar» entre recargas.
export const thawKey = (reminder: Pick<ThawReminder, 'kind' | 'id'>) => `${reminder.kind}-${reminder.id}`

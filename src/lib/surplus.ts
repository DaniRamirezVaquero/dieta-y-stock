import type { DayView } from '@/lib/dayView'
import type { Diet } from '@/lib/diets'
import { isMainRole, type Dish } from '@/lib/dishes'
import type { ExtraMeal } from '@/lib/extraMeals'
import type { Food } from '@/lib/foods'
import type { MealAddition } from '@/lib/mealAdditions'
import type { MealType } from '@/lib/dietLabels'
import type { MealConfirmation } from '@/lib/mealLogs'
import { hasLog } from '@/lib/pendingMeals'
import type { CookingBatch } from '@/lib/planResolve'
import { computeNeeds } from '@/lib/shoppingNeeds'
import type { StockItem } from '@/lib/stock'
import { openState, preparedByDish } from '@/lib/stockView'

// «Qué encaja ahora» (issue 117): lo que sobra en casa es el stock de un alimento menos lo que el plan de toda la casa
// reserva de hoy a hoy + 7. Conservador: ante la duda, se queda reservado. Todo puro.

export type FoodSurplus = {
  foodId: string
  // Stock sin caducar menos lo reservado (≥ 0), congelado incluido.
  surplusG: number
  // De eso, lo que se puede comer ya: fuera del congelador (o sin necesidad de descongelar).
  usableG: number
  // Primera fecha límite de los envases abiertos que se pueden comer ya; null = ninguno caduca abierto.
  deadline: string | null
  // Gramos que hay en el congelador y necesitan descongelarse.
  frozenG: number
  // Fecha límite (la más reciente) de lo abierto que ya se ha pasado; null = nada caducado.
  expiredOn: string | null
}

export type SurplusInput = {
  days: Array<{ date: string; view: DayView }>
  batches: CookingBatch[]
  stock: StockItem[]
  additions: MealAddition[]
  confirmations: MealConfirmation[]
  foods: ReadonlyMap<string, Food>
  // Alimento pedido → equivalente de casa aceptado (mejora 87).
  swaps?: ReadonlyMap<string, string>
  today: string
}

// Lo que no se propone nunca: «hay / no hay», básicos y productos de casa.
const countable = (food: Food) => food.stockMode !== 'presence' && !food.isStaple && !food.household

// Lo que el plan reserva de cada alimento; Infinity = entero (va «a gusto», sin cantidad).
function reservations({ days, batches, stock, additions, confirmations, swaps, today }: SurplusInput): Map<string, number> {
  const { needs } = computeNeeds({ days, batches, prepared: preparedByDish(stock), today })
  const reserved = new Map<string, number>()
  const reserve = (foodId: string, grams: number) => reserved.set(foodId, (reserved.get(foodId) ?? 0) + grams)
  for (const need of needs.values()) reserve(need.foodId, need.toTaste ? Number.POSITIVE_INFINITY : need.grams)
  // Sin objetivo no hay gramos de sus platos (computeNeeds no los pide): lo principal de lo que come queda entero.
  for (const { view } of days) {
    for (const person of view.people) {
      if (person.portions !== null) continue
      for (const item of person.menu.flatMap((entry) => entry.option?.items ?? [])) {
        const ingredients = item.dishId ? (view.catalog.dishes.get(item.dishId)?.ingredients ?? []) : []
        for (const ingredient of ingredients) if (isMainRole(ingredient.role)) reserve(ingredient.foodId, Number.POSITIVE_INFINITY)
      }
    }
  }
  const dates = new Set(days.map((day) => day.date))
  for (const addition of additions) {
    if (!dates.has(addition.date) || hasLog(confirmations, addition.date, addition.meal, addition.userId)) continue
    reserve(addition.foodId, addition.grams)
  }
  // Lo que el alimento pedido no cubre puede salir del equivalente aceptado.
  for (const [from, to] of swaps ?? []) {
    const wanted = reserved.get(from) ?? 0
    const has = stock.reduce((sum, item) => (item.foodId === from ? sum + item.quantity : sum), 0)
    if (wanted > has) reserve(to, wanted - has)
  }
  return reserved
}

export function computeSurplus(input: SurplusInput): Map<string, FoodSurplus> {
  const { stock, foods, today } = input
  const reserved = reservations(input)
  type Sums = { total: number; ready: number; frozen: number; deadline: string | null; expiredOn: string | null }
  const sums = new Map<string, Sums>()
  for (const item of stock) {
    const food = item.foodId === null ? undefined : foods.get(item.foodId)
    if (!food || !countable(food) || item.quantity <= 0) continue
    const current = sums.get(food.id) ?? { total: 0, ready: 0, frozen: 0, deadline: null, expiredOn: null }
    sums.set(food.id, current)
    const { deadline } = item.openedOn === null ? { deadline: null } : openState(item.openedOn, food.openDays, today)
    if (deadline !== null && deadline < today) {
      current.expiredOn = current.expiredOn !== null && current.expiredOn > deadline ? current.expiredOn : deadline
      continue
    }
    current.total += item.quantity
    if (item.location === 'freezer' && food.thawNeeded) {
      current.frozen += item.quantity
      continue
    }
    current.ready += item.quantity
    if (deadline !== null && (current.deadline === null || deadline < current.deadline)) current.deadline = deadline
  }
  return new Map(
    [...sums].map(([foodId, { total, ready, frozen, deadline, expiredOn }]) => {
      const surplusG = Math.max(0, total - (reserved.get(foodId) ?? 0))
      return [foodId, { foodId, surplusG, usableG: Math.min(surplusG, ready), deadline, frozenG: frozen, expiredOn }]
    }),
  )
}

const SNACK_LIKE: readonly MealType[] = ['breakfast', 'mid_morning', 'snack']

// Lo que se come tal cual: lo que las dietas de la casa (con las opciones propias) usan en desayuno, media mañana o
// merienda, directo o dentro de un plato, y lo que ya se ha comido suelto (añadidos y comidas puntuales). Así no sale
// carne cruda ni arroz seco solo porque haya en casa.
export function candidateFoodIds(
  diets: Iterable<Diet>,
  dishes: ReadonlyMap<string, Dish>,
  additions: readonly MealAddition[],
  extraMeals: readonly ExtraMeal[],
): Set<string> {
  const ids = new Set<string>()
  for (const diet of diets) {
    for (const slot of diet.slots) {
      if (!SNACK_LIKE.includes(slot.meal)) continue
      for (const option of slot.allOptions) {
        if (option.archived) continue
        for (const item of option.items) {
          if (item.foodId) ids.add(item.foodId)
          for (const ingredient of (item.dishId ? dishes.get(item.dishId)?.ingredients : undefined) ?? []) ids.add(ingredient.foodId)
        }
      }
    }
  }
  for (const addition of additions) ids.add(addition.foodId)
  for (const extra of extraMeals) for (const person of extra.people) for (const item of person.items) ids.add(item.foodId)
  return ids
}

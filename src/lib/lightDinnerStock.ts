import { fixedLines } from '@/lib/dayPortions'
import { personEntry, type DayPerson, type DayView } from '@/lib/dayView'
import type { Food } from '@/lib/foods'
import { additionsOf } from '@/lib/mealAdditionsView'
import { computeNeeds } from '@/lib/shoppingNeeds'
import type { ShoppingStatic } from '@/lib/shoppingWeek'
import { preparedByDish, usableStock } from '@/lib/stockView'

// El stock libre de la cena ligera (issue 274): lo que hay a mano menos lo que el plan de toda la casa pide desde esta
// cena hasta la próxima compra, que es el lunes (docs/producto.md). Puro.

export type Reserved = {
  date: string
  // Gramos pedidos por alimento.
  grams: ReadonlyMap<string, number>
  // Pedidos sin saber cuánto («a gusto», sin objetivo): no se sabe si sobra, así que no se toca nada.
  blocked: ReadonlySet<string>
}

// Gramos libres de un alimento. Lo congelado y lo pasado de «gastar hasta» no cuentan. De lo que no se pesa (por
// envases, hay / no hay) no se sabe cuánto queda: solo vale si consta que hay y nada reservado lo pide.
export function freeGrams(view: DayView, food: Food): number {
  const { reserved } = view
  if (!reserved || reserved.blocked.has(food.id)) return 0
  const items = usableStock(view.stock, view.catalog.foods, reserved.date).filter(
    (item) => item.foodId === food.id && item.location !== 'freezer' && item.quantity > 0,
  )
  const wanted = reserved.grams.get(food.id) ?? 0
  if (food.stockMode === 'weighed') return Math.max(0, items.reduce((sum, item) => sum + item.quantity, 0) - wanted)
  const has = items.length > 0 || view.presence.get(food.id)?.inStock === true
  return has && wanted === 0 ? Number.POSITIVE_INFINITY : 0
}

// `statics` es la lista de la semana en curso (hoy … domingo, y la siguiente por las tandas que se cocinan antes): el
// domingo solo reserva lo de hoy, porque lo del lunes lo repone la compra. `today` es el día que se ve en «Hoy»; de él
// salen el stock y las cenas ligeras ya aceptadas. La cena del plan de `userId` de hoy es la que se sustituye: no se
// reserva, pero su batido y lo añadido siguen.
export function reservedStock(statics: ShoppingStatic, today: DayView, userId: string, date: string): Reserved {
  const foods = today.catalog.foods
  const grams = new Map<string, number>()
  const blocked = new Set<string>()
  const add = (foodId: string, amount: number) => grams.set(foodId, (grams.get(foodId) ?? 0) + amount)

  const without = (person: DayPerson): DayPerson =>
    person.member.userId === userId ? { ...person, awayMeals: [...person.awayMeals, 'dinner'] } : person
  const views = statics.views.map((day) => (day.date === date ? { date, view: { ...day.view, people: day.view.people.map(without) } } : day))

  const { needs } = computeNeeds({
    days: [...views, ...(statics.after ?? [])],
    batches: statics.data.plan.batches,
    prepared: preparedByDish(usableStock(today.stock, foods, date)),
    today: date,
    until: statics.range.dates.at(-1),
  })
  for (const [foodId, need] of needs) {
    add(foodId, need.grams)
    if (need.toTaste) blocked.add(foodId)
  }

  // Lo que la compra no mira: los básicos y los platos de quien no tiene objetivo.
  for (const { date: day, view } of views) {
    for (const house of view.menu) {
      const logged = view.confirmations.find((item) => item.date === day && item.meal === house.meal)?.logs ?? []
      for (const person of view.people) {
        if (person.awayMeals.includes(house.meal) || logged.some((log) => log.userId === person.member.userId)) continue
        const entry = personEntry(house, person, view.catalog)
        for (const line of fixedLines(entry, view.catalog)) {
          if (!line.alwaysAtHome) continue
          if (line.grams === null) blocked.add(line.foodId)
          else add(line.foodId, line.grams)
        }
        if (person.portions !== null) continue
        for (const item of entry.option?.items ?? []) {
          for (const ingredient of (item.dishId === null ? null : view.catalog.dishes.get(item.dishId))?.ingredients ?? []) {
            blocked.add(ingredient.foodId)
          }
        }
      }
    }
  }

  const person = today.people.find((item) => item.member.userId === userId)
  if (person && !today.confirmations.some((item) => item.meal === 'dinner' && item.logs.some((log) => log.userId === userId))) {
    const shake = person.portions?.shake
    if (shake?.meal === 'dinner') add(shake.foodId, shake.grams)
    for (const addition of additionsOf(person, 'dinner')) add(addition.foodId, addition.grams)
  }
  // Las cenas ligeras ya aceptadas hoy (la compra las da por quitadas).
  for (const lightening of today.lightenings ?? []) {
    for (const meal of lightening.meals) {
      const eaten = today.confirmations.some((item) => item.meal === meal.meal && item.logs.some((log) => log.userId === lightening.userId))
      if (!eaten) for (const item of meal.light?.items ?? []) add(item.foodId, item.grams)
    }
  }

  // Con un equivalente aceptado, lo pedido sale antes de él.
  for (const swap of statics.data.swaps ?? []) {
    if (!swap.accepted) continue
    if (blocked.has(swap.foodId)) blocked.add(swap.useFoodId)
    const wanted = grams.get(swap.foodId) ?? 0
    const has = today.stock.reduce((sum, item) => (item.foodId === swap.useFoodId ? sum + item.quantity : sum), 0)
    const moved = Math.min(wanted, has)
    if (moved <= 0) continue
    add(swap.foodId, -moved)
    add(swap.useFoodId, moved)
  }
  return { date, grams, blocked }
}

import { addDays } from '@/lib/dates'
import type { StockItem } from '@/lib/stock'
import { preparedByDish, usableStock } from '@/lib/stockView'
import type { Food } from '@/lib/foods'
import type { MercadonaAisle } from '@/lib/mercadona'
import { withExtras } from '@/lib/shoppingExtras'
import { buildShoppingList, rowKey, type ShoppingList } from '@/lib/shoppingList'
import { computeNeeds, type NeedsResult } from '@/lib/shoppingNeeds'
import { rotationWeekAt } from '@/lib/shoppingRange'
import type { ShoppingStatic, ShoppingStock } from '@/lib/shoppingWeek'

// Lo que habrá en casa al empezar la lista: si es una semana futura, sin lo que se comerá hasta entonces (lo de la
// semana en curso que falte se compra con ella, así que el stock no baja de cero). Lo ya comprado para las semanas de
// la lista no se toca.
function stockAtStart(statics: ShoppingStatic, stock: ShoppingStock, today: string): { stock: StockItem[]; prepared: Map<string, number> } {
  const prepared = preparedByDish(stock.stock)
  const start = statics.range.dates[0]
  if (!statics.before?.length || !start) return { stock: stock.stock, prepared }
  const { needs, preparedLeft } = computeNeeds({
    days: [...statics.before, ...statics.views],
    batches: statics.data.plan.batches,
    prepared,
    today,
    until: addDays(start, -1),
  })
  const foods = new Map(statics.data.foods.map((food) => [food.id, food]))
  const eaten = new Map([...needs].map(([foodId, need]) => [foodId, need.grams]))
  // Con un equivalente aceptado, lo comido sale antes de él.
  for (const swap of statics.data.swaps ?? []) {
    if (!swap.accepted) continue
    const wanted = eaten.get(swap.foodId) ?? 0
    const has = stock.stock.reduce((sum, item) => (item.foodId === swap.useFoodId ? sum + item.quantity : sum), 0)
    const moved = Math.min(wanted, has)
    if (moved <= 0) continue
    eaten.set(swap.foodId, wanted - moved)
    eaten.set(swap.useFoodId, (eaten.get(swap.useFoodId) ?? 0) + moved)
  }
  const mine = new Set(statics.range.mondays)
  const left = usableStock(stock.stock, foods, today).map((item) => {
    if (item.foodId === null || (item.listWeek !== null && mine.has(item.listWeek))) return item
    const used = Math.min(item.quantity, Math.max(0, eaten.get(item.foodId) ?? 0))
    if (used === 0) return item
    eaten.set(item.foodId, (eaten.get(item.foodId) ?? 0) - used)
    return { ...item, quantity: item.quantity - used }
  })
    // Lo abierto que caduca antes de que empiece la lista tampoco estará.
  return { stock: usableStock(left.filter((item) => item.quantity > 0), foods, start), prepared: preparedLeft }
}

// La lista de la compra a partir de lo cargado: la misma cuenta para la pantalla y para el MCP.
export function shoppingNeedsFor(statics: ShoppingStatic, stock: ShoppingStock, today: string): NeedsResult {
  const planned = computeNeeds({
    days: [...statics.views, ...(statics.after ?? [])],
    batches: statics.data.plan.batches,
    prepared: stockAtStart(statics, stock, today).prepared,
    today,
    from: statics.range.dates[0],
    until: statics.range.dates.at(-1),
  })
  return withExtras(planned, stock.extras, statics.range.mondays)
}

export function shoppingListFor(input: {
  needs: NeedsResult
  statics: ShoppingStatic
  stock: ShoppingStock
  foods: Map<string, Food>
  aisles?: ReadonlyMap<number, MercadonaAisle>
  today: string
  marginPct: number
}): ShoppingList {
  const { needs, statics, stock, foods, aisles, today, marginPct } = input
  return buildShoppingList({
    needs,
    foods,
    stock: stockAtStart(statics, stock, today).stock,
    purchases: stock.purchases,
    mondays: statics.range.mondays,
    weekOf: (weekMonday) => rotationWeekAt(statics.data.diets, weekMonday),
    presence: stock.presence,
    skips: new Set(stock.skips.map((skip) => rowKey(skip))),
    aisles,
    today,
    marginPct,
    swaps: statics.data.swaps,
  })
}

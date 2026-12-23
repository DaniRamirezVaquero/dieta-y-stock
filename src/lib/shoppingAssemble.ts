import { preparedByDish } from '@/lib/stockView'
import type { Food } from '@/lib/foods'
import type { MercadonaAisle } from '@/lib/mercadona'
import { withExtras } from '@/lib/shoppingExtras'
import { buildShoppingList, rowKey, type ShoppingList } from '@/lib/shoppingList'
import { computeNeeds, type NeedsResult } from '@/lib/shoppingNeeds'
import { rotationWeekAt } from '@/lib/shoppingRange'
import type { ShoppingStatic, ShoppingStock } from '@/lib/shoppingWeek'

// La lista de la compra a partir de lo cargado: la misma cuenta para la pantalla y para el MCP.
export function shoppingNeedsFor(statics: ShoppingStatic, stock: ShoppingStock, today: string): NeedsResult {
  const planned = computeNeeds({
    days: statics.views,
    batches: statics.data.plan.batches,
    prepared: preparedByDish(stock.stock),
    today,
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
    stock: stock.stock,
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

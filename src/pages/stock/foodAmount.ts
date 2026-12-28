import { formatDecimal } from '@/lib/decimal'
import type { Food } from '@/lib/foods'
import type { StockItem } from '@/lib/stock'
import { groupQuantity, openState, type FoodStockGroup, type StockQuantity } from '@/lib/stockView'

export const sumOf = (items: StockItem[]) => items.reduce((sum, item) => sum + item.quantity, 0)

// Un mismo formato en el total, en cada sitio y en cada envase de la ficha: en la unidad en que se gasta
// (#278) y, en lo que se pesa, gramos exactos (nunca kilos, para poder sumar de un vistazo).
export function foodAmount(group: FoodStockGroup, food: Food, items: StockItem[] = group.items): StockQuantity {
  const total = sumOf(items)
  const quantity = groupQuantity({ ...group, food, items, total })
  return quantity.primary.endsWith(' kg') ? { ...quantity, primary: `${formatDecimal(total, 0)} g` } : quantity
}

// Solo la cifra que manda, para frases («Se vacían los 630 g…»).
export function foodAmountText(group: FoodStockGroup, food: Food, items: StockItem[] = group.items): string {
  return foodAmount(group, food, items).primary
}

// Un abierto perecedero que hay que gastar ya. Lo del congelador no se estropea.
export function isUrgent(item: StockItem, food: Food, today: string): boolean {
  if (item.openedOn === null || item.location === 'freezer') return false
  return openState(item.openedOn, food.openDays, today).urgent
}

import { formatDecimal } from '@/lib/decimal'
import type { Food } from '@/lib/foods'
import type { StockItem } from '@/lib/stock'
import { groupQuantityText, openState, type FoodStockGroup } from '@/lib/stockView'

export const sumOf = (items: StockItem[]) => items.reduce((sum, item) => sum + item.quantity, 0)

// Un mismo formato en el total, en cada sitio y en cada envase de la ficha: gramos (nunca kilos) y, en lo que va
// «por envase», envases.
export function foodAmountText(group: FoodStockGroup, food: Food, items: StockItem[] = group.items): string {
  const total = sumOf(items)
  if (food.stockMode === 'by_pack') {
    const text = groupQuantityText({ ...group, items, total })
    if (!text.endsWith(' kg')) return text
  }
  return `${formatDecimal(total, 0)} g`
}

// Un abierto perecedero que hay que gastar ya. Lo del congelador no se estropea.
export function isUrgent(item: StockItem, food: Food, today: string): boolean {
  if (item.openedOn === null || item.location === 'freezer') return false
  return openState(item.openedOn, food.openDays, today).urgent
}

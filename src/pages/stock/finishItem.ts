import type { Food } from '@/lib/foods'
import { setStockQuantity, type StockItem } from '@/lib/stock'
import { afterFinishing, stockQuantityText } from '@/lib/stockView'

// Lo que quedaría del lote al acabar un envase; null = la fila se acaba entera.
export function lotLeft(item: StockItem, food: Food | undefined): string | null {
  const quantity = food?.stockMode === 'by_pack' ? afterFinishing(item, food) : 0
  return quantity > 0 ? stockQuantityText({ ...item, quantity }, food) : null
}

// «Se acabó» de un envase a ojo: el aviso y la acción que lo guarda (de un lote cerrado sale un envase).
export function finishItemRequest(householdId: string, item: StockItem, food: Food | undefined, name: string) {
  const quantity = afterFinishing(item, food)
  const done =
    quantity === 0
      ? `${name}: envase dado por acabado.`
      : `${name}: un envase acabado, quedan ${stockQuantityText({ ...item, quantity }, food)}.`
  return { done, action: () => setStockQuantity(householdId, item.id, quantity, 'consume') }
}

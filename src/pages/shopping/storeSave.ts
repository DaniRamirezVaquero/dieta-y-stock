import type { StorageLocation } from '@/lib/catalogLabels'
import type { StoreLine } from '@/lib/shoppingStore'
import { clearStockThawed, moveStock, repackPurchase, type StockPackInput } from '@/lib/stock'

// Guarda una línea de «Dónde guardar»: la traslada, o, si va al congelador con paquetes numerados, mete los paquetes
// con la misma semana de compra y quita el envase entero, en una sola operación (o entra todo o nada).
// Devuelve el mensaje de error, o null si fue bien.
export async function saveStoreLine(
  householdId: string,
  line: StoreLine,
  to: StorageLocation,
  packs: StockPackInput[] | null,
): Promise<string | null> {
  if (packs) {
    const repacked = await repackPurchase(householdId, line.itemId, {
      kind: 'purchase',
      foodId: line.foodId,
      quantity: line.grams,
      location: 'freezer',
      listWeek: line.listWeek,
      packs,
    })
    return repacked.error?.message ?? null
  }
  if (to === line.current) return null
  for (const itemId of line.itemIds) {
    const moved = await moveStock(householdId, itemId, to)
    if (moved.error) return moved.error.message
    // Una compra recién hecha no venía congelada aunque su sitio propuesto fuera el congelador (#313).
    if (line.current !== 'freezer') continue
    const cleared = await clearStockThawed(householdId, itemId)
    if (cleared.error) return cleared.error.message
  }
  return null
}

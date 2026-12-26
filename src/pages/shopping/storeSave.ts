import type { StorageLocation } from '@/lib/catalogLabels'
import type { StoreLine } from '@/lib/shoppingStore'
import { moveStock, repackPurchase, type StockPackInput } from '@/lib/stock'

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
  return (await moveStock(householdId, line.itemId, to)).error?.message ?? null
}

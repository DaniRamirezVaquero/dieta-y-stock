import type { StorageLocation } from '@/lib/catalogLabels'
import type { StoreLine } from '@/lib/shoppingStore'
import { addStock, moveStock, undoPurchase, type StockPackInput } from '@/lib/stock'

// Guarda una línea de «Dónde guardar»: la traslada, o, si va al congelador con paquetes numerados, mete los paquetes
// con la misma semana de compra y deshace el envase entero (primero lo nuevo: si algo falla no se pierde la compra).
// Devuelve el mensaje de error, o null si fue bien.
export async function saveStoreLine(
  householdId: string,
  line: StoreLine,
  to: StorageLocation,
  packs: StockPackInput[] | null,
): Promise<string | null> {
  if (packs) {
    const added = await addStock(householdId, {
      kind: 'purchase',
      foodId: line.foodId,
      quantity: line.grams,
      location: 'freezer',
      listWeek: line.listWeek,
      packs,
    })
    if (added.error) return added.error.message
    const undone = await undoPurchase(householdId, line.itemId)
    return undone.error?.message ?? null
  }
  if (to === line.current) return null
  return (await moveStock(householdId, line.itemId, to)).error?.message ?? null
}

import type { StorageLocation } from '@/lib/catalogLabels'
import type { Result } from '@/lib/result'
import { moveStock, moveStockRefrozen } from '@/lib/stock'

// Deshacer un traslado: cada envase movido vuelve a donde estaba. Lo usan «Mover» de Stock y «Pasar a la nevera».
// Para en el primer fallo. `refrozen`: se marcaron al moverlos y hay que quitar la marca. `then`: algo más por envase.
export async function putBack(
  householdId: string,
  ids: string[],
  to: StorageLocation,
  refrozen = false,
  then?: (id: string) => Promise<void>,
): Promise<Result<null>> {
  for (const id of ids) {
    const { error } = refrozen ? await moveStockRefrozen(householdId, id, to, false) : await moveStock(householdId, id, to)
    if (error) return { data: null, error }
    await then?.(id)
  }
  return { data: null, error: null }
}

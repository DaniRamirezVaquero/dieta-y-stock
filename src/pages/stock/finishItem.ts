import { setFoodPresence } from '@/lib/foodPresence'
import type { Result } from '@/lib/result'
import { setStockQuantity, type StockItem } from '@/lib/stock'

// «No queda nada» de un alimento: cada envase a 0 como consumido, en serie, y lo «hay» (`presentFoodId`) a «no hay».
// Para en el primer fallo.
export function emptyFoodRequest(householdId: string, items: StockItem[], presentFoodId: string | null) {
  return async (): Promise<Result<null>> => {
    for (const item of items) {
      const result = await setStockQuantity(householdId, item.id, 0, 'consume')
      if (result.error) return result
    }
    return presentFoodId === null ? { data: null, error: null } : setFoodPresence(householdId, presentFoodId, false)
  }
}

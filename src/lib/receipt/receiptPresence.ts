import { setFoodPresence } from '@/lib/foodPresence'
import type { Food } from '@/lib/foods'
import type { ImportPayload } from './receiptMatch'

// El ticket mete gramos, pero de un alimento «hay / no hay» la compra solo mira la presencia: tras importarlo se
// apunta que hay, como comprado de la lista del ticket. Devuelve los nombres de los que no se han podido apuntar.
export async function markReceiptPresence(householdId: string, payload: ImportPayload, foods: Food[]): Promise<string[]> {
  const bought = new Set(payload.lines.flatMap((line) => (line.action === 'stock' ? [line.food_id] : [])))
  const failed: string[] = []
  for (const food of foods) {
    if (food.stockMode !== 'presence' || !bought.has(food.id)) continue
    const { error } = await setFoodPresence(householdId, food.id, true, payload.list_week)
    if (error) failed.push(food.name)
  }
  return failed
}

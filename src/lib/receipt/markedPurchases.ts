import { LOAD_FAILED } from '@/lib/catalogErrors'
import { addDays, todayISO } from '@/lib/dates'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import { defaultListWeek, otherListWeek } from './receiptMatch'

// Una compra marcada a mano en la lista. `grams`: lo que entró al marcarla, aunque ya se haya gastado.
export type MarkedPurchase = { itemId: string; foodId: string; grams: number }

// Lo normal es marcar el mismo día del ticket; se admite algo de margen (marcar la víspera o unos días después).
const DAYS_BEFORE = 1
const DAYS_AFTER = 3

// Lo marcado en la lista esos días. No cuenta lo que entró con otro ticket (misma hora que su fila en `receipts`) ni
// los paquetes numerados de la carnicería.
export async function fetchMarkedPurchases(householdId: string, purchasedOn: string): Promise<Result<MarkedPurchase[]>> {
  const week = defaultListWeek(purchasedOn)
  const [items, receipts] = await Promise.all([
    supabase
      .from('stock_items')
      .select('id, food_id, created_at, pack_no, stock_movements(kind, delta)')
      .eq('household_id', householdId)
      .in('list_week', [week, otherListWeek(purchasedOn, week)])
      .order('created_at'),
    supabase.from('receipts').select('created_at').eq('household_id', householdId),
  ])
  if (items.error || receipts.error) return failure(LOAD_FAILED)
  const fromTicket = new Set(receipts.data.map((receipt) => receipt.created_at))
  const from = addDays(purchasedOn, -DAYS_BEFORE)
  const to = addDays(purchasedOn, DAYS_AFTER)
  return {
    data: items.data.flatMap((row) => {
      const day = todayISO(new Date(row.created_at))
      if (row.food_id === null || row.pack_no !== null || fromTicket.has(row.created_at) || day < from || day > to) return []
      const grams = row.stock_movements
        .filter((movement) => movement.kind === 'purchase')
        .reduce((total, movement) => total + Number(movement.delta), 0)
      return grams > 0 ? [{ itemId: row.id, foodId: row.food_id, grams }] : []
    }),
    error: null,
  }
}

// Lo marcado de cada alimento va a la primera línea del ticket que lo mete en el stock.
export function markedByLine(
  marked: MarkedPurchase[],
  lines: Array<{ key: string; foodId: string }>,
): Map<string, { ids: string[]; grams: number }> {
  const result = new Map<string, { ids: string[]; grams: number }>()
  const taken = new Set<string>()
  for (const line of lines) {
    if (taken.has(line.foodId)) continue
    const found = marked.filter((purchase) => purchase.foodId === line.foodId)
    if (found.length === 0) continue
    taken.add(line.foodId)
    result.set(line.key, {
      ids: found.map((purchase) => purchase.itemId),
      grams: found.reduce((total, purchase) => total + purchase.grams, 0),
    })
  }
  return result
}

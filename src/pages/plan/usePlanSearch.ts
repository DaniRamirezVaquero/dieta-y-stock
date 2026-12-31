import { useCallback, useEffect, useMemo, useState } from 'react'
import { weekFoods, type SearchFood } from '@/lib/planSearch'
import { loadShoppingStatic, type ShoppingStatic } from '@/lib/shoppingWeek'
import { fetchStock, type StockItem } from '@/lib/stock'

export type PlanSearchState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; foods: SearchFood[]; stock: StockItem[]; statics: ShoppingStatic }

// La semana buscada, con los mismos datos que la lista de la compra.
export function usePlanSearch(householdId: string, monday: string, today: string): { state: PlanSearchState; retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const key = `${householdId}|${monday}|${today}|${attempt}`
  const [loaded, setLoaded] = useState<{ key: string; statics: ShoppingStatic | null; stock: StockItem[] | null } | null>(null)

  useEffect(() => {
    let ignore = false
    Promise.all([loadShoppingStatic(householdId, monday, today, 'week'), fetchStock(householdId)])
      .then(([statics, stock]) => ({ statics: statics.data, stock: stock.data }))
      .catch(() => ({ statics: null, stock: null }))
      .then((result) => {
        if (!ignore) setLoaded({ key, ...result })
      })
    return () => {
      ignore = true
    }
  }, [householdId, monday, today, key])

  const current = loaded?.key === key ? loaded : null
  const state = useMemo((): PlanSearchState => {
    if (!current) return { status: 'loading' }
    const { statics, stock } = current
    if (!statics || !stock) return { status: 'error' }
    try {
      return { status: 'ready', foods: weekFoods(statics, stock, monday, today), stock, statics }
    } catch {
      return { status: 'error' }
    }
  }, [current, monday, today])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  return { state, retry }
}

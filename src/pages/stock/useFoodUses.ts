import { useCallback, useEffect, useMemo, useState } from 'react'
import { mondayOf } from '@/lib/dates'
import { foodUses, type FoodUses } from '@/lib/foodUses'
import type { Food } from '@/lib/foods'
import { computeNeeds } from '@/lib/shoppingNeeds'
import { loadShoppingStatic, type ShoppingStatic } from '@/lib/shoppingWeek'
import type { StockItem } from '@/lib/stock'
import { preparedByDish } from '@/lib/stockView'

export type FoodUsesState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; uses: FoodUses }

// Lo que el plan pide de este alimento, con los mismos datos y el mismo motor que la lista de la compra. Llega aparte,
// sin retrasar la ficha.
export function useFoodUses(
  householdId: string | null,
  today: string,
  foodId: string,
  items: StockItem[] | undefined,
  foods: ReadonlyMap<string, Food> | undefined,
): { state: FoodUsesState; retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const key = `${householdId}|${today}|${attempt}`
  const [loaded, setLoaded] = useState<{ key: string; statics: ShoppingStatic | null } | null>(null)

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    loadShoppingStatic(householdId, mondayOf(today), today, 'week')
      .then((result) => result.data)
      .catch(() => null)
      .then((statics) => {
        if (!ignore) setLoaded({ key, statics })
      })
    return () => {
      ignore = true
    }
  }, [householdId, today, key])

  const statics = loaded?.key === key ? loaded.statics : undefined
  const state = useMemo((): FoodUsesState => {
    if (statics === undefined || !items || !foods) return { status: 'loading' }
    if (statics === null) return { status: 'error' }
    try {
      const days = [...statics.views, ...(statics.after ?? [])]
      const { lines } = computeNeeds({ days, batches: statics.data.plan.batches, prepared: preparedByDish(items), today })
      return { status: 'ready', uses: foodUses({ foodId, lines, days, stock: items, foods, today }) }
    } catch {
      return { status: 'error' }
    }
  }, [statics, items, foods, foodId, today])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  return { state, retry }
}

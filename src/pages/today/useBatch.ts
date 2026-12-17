import { useEffect, useState } from 'react'
import type { MealType } from '@/lib/dietLabels'
import type { BatchContext } from '@/lib/mealBatch'
import { fetchBatchPlan } from '@/lib/plan'
import type { DayView } from './useDayPortions'

export type BatchState = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; batch: BatchContext | null }

// Las comidas de la tanda y las ausencias de esas fechas: la semana del día las recorta.
export function useBatch(householdId: string, day: DayView, date: string, meal: MealType, attempt: number): BatchState {
  const known = day.batches.find((item) => item.meals.some((m) => m.date === date && m.meal === meal)) ?? null
  const [loaded, setLoaded] = useState<{ key: string; state: BatchState } | null>(null)
  const key = `${known?.id}|${attempt}`

  useEffect(() => {
    if (!known) return
    let ignore = false
    fetchBatchPlan(householdId, known.id).then((result) => {
      if (ignore) return
      const state: BatchState = result.data
        ? { status: 'ready', batch: { id: known.id, dishId: known.dishId, cookOn: known.cookOn, ...result.data } }
        : { status: 'failed' }
      setLoaded({ key, state })
    })
    return () => {
      ignore = true
    }
  }, [householdId, known, key])

  if (!known) return { status: 'ready', batch: null }
  return loaded?.key === key ? loaded.state : { status: 'loading' }
}

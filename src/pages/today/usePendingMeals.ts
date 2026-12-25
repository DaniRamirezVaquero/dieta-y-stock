import { useCallback, useEffect, useState } from 'react'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { useDataVersion } from '@/lib/useDataVersion'
import { fetchPendingMeals, type PendingMeal } from '@/lib/pendingMeals'

export type PendingMealsState =
  | { status: 'loading' }
  | { status: 'failed'; reload: () => void }
  | { status: 'ready'; meals: PendingMeal[] }

type Loaded = { key: string; state: PendingMealsState }

// Comidas de los últimos días sin confirmar. `reloadKey` fuerza otra carga (p. ej. al confirmar una comida).
export function usePendingMeals(householdId: string | null, today: string, reloadKey: number): PendingMealsState {
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(() => recall(`pending|${householdId}|${today}`))
  const version = useDataVersion()
  const key = `${householdId}|${today}|${reloadKey}|${attempt}`
  const reload = useCallback(() => setAttempt((current) => current + 1), [])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const { isCurrent } = watchWrites()
    fetchPendingMeals(householdId, today)
      .then((result) => {
        if (ignore) return
        const next: Loaded = {
          key,
          state: result.data
            ? { status: 'ready', meals: result.data }
            : { status: 'failed', reload },
        }
        if (result.data) remember(`pending|${householdId}|${today}`, next, isCurrent)
        setLoaded(next)
      })
      .catch(() => {
        if (!ignore) setLoaded({ key, state: { status: 'failed', reload } })
      })
    return () => {
      ignore = true
    }
  }, [householdId, today, key, reload, version])

  // Al recargar se enseña lo anterior hasta que llegue lo nuevo.
  return loaded ? loaded.state : { status: 'loading' }
}

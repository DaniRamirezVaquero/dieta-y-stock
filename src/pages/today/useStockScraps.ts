import { useCallback, useEffect, useMemo, useState } from 'react'
import { watchWrites } from '@/lib/dataCache'
import { mealUsage } from '@/lib/mealConsumption'
import { recall, remember } from '@/lib/screenMemory'
import { fetchStockScraps, scrapGroups, type ScrapGroup, type StockScrap } from '@/lib/stockScraps'
import { scrapsSaved } from './scrapsSaving'
import type { DayView } from './useDayPortions'

type Loaded = { key: string; scraps: StockScrap[]; failed?: boolean }

const NONE: ScrapGroup[] = []

// Los restos por revisar de la casa (issue 420), agrupados por alimento y sitio. `view` es el día de hoy: sus alimentos
// y lo que aún gastarán las comidas sin confirmar (ese resto tiene dueño). `reloadKey` fuerza otra lectura.
export function useStockScraps(
  householdId: string | null,
  today: string,
  view: DayView | null,
  reloadKey: number | string,
): { groups: ScrapGroup[]; loaded: boolean; failed: boolean; retry: () => void } {
  const [loaded, setLoaded] = useState<Loaded | null>(() => recall(`scraps|${householdId}`))
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  const key = `${householdId}|${today}|${reloadKey}|${attempt}`

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    // Lo que se acaba de contestar en «Pendientes» se guarda antes de volver a leer.
    scrapsSaved()
      .then(() => {
        const { isCurrent } = watchWrites()
        return fetchStockScraps(householdId).then((result) => {
          if (ignore) return
          const next = { key, scraps: result.data ?? [], failed: !result.data }
          if (result.data) remember(`scraps|${householdId}`, next, isCurrent)
          setLoaded(next)
        })
      })
      .catch(() => {
        if (!ignore) setLoaded({ key, scraps: [], failed: true })
      })
    return () => {
      ignore = true
    }
  }, [householdId, today, key])

  const scraps = loaded?.scraps
  const groups = useMemo(() => {
    if (!view || !scraps || scraps.length === 0) return NONE
    const pending = new Map<string, number>()
    for (const entry of view.menu) {
      mealUsage(entry, view, today, { onlyPending: true }).forEach((grams, foodId) => pending.set(foodId, (pending.get(foodId) ?? 0) + grams))
    }
    return scrapGroups(scraps, view.catalog.foods, pending)
  }, [view, scraps, today])

  // Al recargar se enseña lo anterior hasta que llegue lo nuevo.
  const current = loaded !== null && loaded.key === key
  return { groups, loaded: current, failed: current && loaded.failed === true, retry }
}

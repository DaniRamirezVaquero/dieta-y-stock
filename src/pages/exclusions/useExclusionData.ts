import { useCallback, useEffect, useState } from 'react'
import { todayISO } from '@/lib/dates'
import { buildDayView, type DayView } from '@/lib/dayView'
import type { Diet } from '@/lib/diets'
import type { FoodExclusion } from '@/lib/foodExclusions'
import { fetchDayData } from '@/lib/today'

export type ExclusionData = { view: DayView; diets: Diet[]; exclusions: FoodExclusion[] }
export type ExclusionDataState =
  | { status: 'loading' }
  | { status: 'failed'; reload: () => void }
  | ({ status: 'ready'; reload: () => void } & ExclusionData)

async function load(householdId: string): Promise<ExclusionData | null> {
  try {
    const date = todayISO()
    const { data } = await fetchDayData(householdId, date)
    return data ? { view: buildDayView(data, date), diets: [...data.dietsById.values()], exclusions: data.exclusions ?? [] } : null
  } catch {
    return null
  }
}

// Lo que hace falta para elegir qué no se come y ver cómo quedan los platos: los alimentos, las dietas vigentes y las
// cantidades de hoy. `householdId` null = no carga (hoja cerrada).
export function useExclusionData(householdId: string | null): ExclusionDataState {
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; data: ExclusionData | null } | null>(null)
  const key = `${householdId}|${attempt}`

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    load(householdId).then((data) => {
      if (!ignore) setLoaded({ key, data })
    })
    return () => {
      ignore = true
    }
  }, [householdId, key])

  const reload = useCallback(() => setAttempt((current) => current + 1), [])
  if (!householdId || !loaded || !loaded.key.startsWith(`${householdId}|`)) return { status: 'loading' }
  if (!loaded.data) return loaded.key === key ? { status: 'failed', reload } : { status: 'loading' }
  return { status: 'ready', reload, ...loaded.data }
}

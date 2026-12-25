import { useCallback, useEffect, useState } from 'react'
import { buildDayView, type DayView } from '@/lib/dayView'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { fetchDayData } from '@/lib/today'
import { useDataVersion } from '@/lib/useDataVersion'

export type { DayPerson, DayView } from '@/lib/dayView'

export type DayState =
  | { status: 'loading' }
  | { status: 'failed'; reload: () => void }
  // reload recarga sin vaciar la pantalla (el contenido anterior se queda hasta que llegue el nuevo).
  | ({ status: 'ready'; reload: () => void } & DayView)

type LoadResult = { error: true } | { error: false; view: DayView }
type Loaded = { key: string; scope: string; result: LoadResult }

// Un fallo al cargar o al calcular el día acaba en estado de error, nunca en un «Cargando» eterno.
async function loadDay(householdId: string, date: string): Promise<LoadResult> {
  try {
    const { data } = await fetchDayData(householdId, date)
    return data ? { error: false, view: buildDayView(data, date) } : { error: true }
  } catch {
    return { error: true }
  }
}

// Carga el día y calcula las cantidades; la misma carga sirve a «Hoy» y a la ficha de cocina.
// `live` (solo «Hoy»): empieza por lo último que se vio de ese día y se actualiza solo cuando cambian los datos. Los
// formularios no lo usan: lo que se está rellenando no puede cambiar debajo.
export function useDayPortions(householdId: string | null, date: string, { live = false } = {}): DayState {
  const dataVersion = useDataVersion()
  const version = live ? dataVersion : 0
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const scope = `${householdId}|${date}`
  const key = `${scope}|${attempt}`

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const { isCurrent } = watchWrites()
    loadDay(householdId, date).then((result) => {
      if (ignore) return
      const next: Loaded = { key, scope, result }
      if (live && !result.error) remember(`day|${scope}`, next, isCurrent)
      setLoaded(next)
    })
    return () => {
      ignore = true
    }
  }, [householdId, date, key, scope, live, version])

  const reload = useCallback(() => setAttempt((current) => current + 1), [])
  // Al recargar el mismo día se enseña lo anterior hasta que llegue lo nuevo; al cambiar de día, Cargando.
  const shown = loaded?.scope === scope ? loaded : live ? recall<Loaded>(`day|${scope}`) : null
  if (!shown) return { status: 'loading' }
  return shown.result.error ? { status: 'failed', reload } : { status: 'ready', reload, ...shown.result.view }
}

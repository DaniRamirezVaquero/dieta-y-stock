import { useCallback, useEffect, useState } from 'react'
import { buildDayView, type DayView } from '@/lib/dayView'
import { fetchDayData } from '@/lib/today'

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
export function useDayPortions(householdId: string | null, date: string): DayState {
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const scope = `${householdId}|${date}`
  const key = `${scope}|${attempt}`

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    loadDay(householdId, date).then((result) => {
      if (!ignore) setLoaded({ key, scope, result })
    })
    return () => {
      ignore = true
    }
  }, [householdId, date, key, scope])

  const reload = useCallback(() => setAttempt((current) => current + 1), [])
  // Al recargar el mismo día se enseña lo anterior hasta que llegue lo nuevo; al cambiar de día, Cargando.
  if (!loaded || loaded.scope !== scope) return { status: 'loading' }
  return loaded.result.error ? { status: 'failed', reload } : { status: 'ready', reload, ...loaded.result.view }
}

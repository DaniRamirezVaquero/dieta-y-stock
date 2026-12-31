import { useEffect, useMemo, useState } from 'react'
import { detectExcess } from '@/lib/compensation'
import { mondayOf, todayISO } from '@/lib/dates'
import { reservedStock, type Reserved } from '@/lib/lightDinnerStock'
import { loadShoppingStatic } from '@/lib/shoppingWeek'
import { useAppNow } from './useAppNow'
import type { DayState } from './useDayPortions'

type Loaded = { scope: string; reserved: Reserved | undefined }

// El día con lo que el plan reserva hasta la próxima compra (issue 274). Solo se carga con un exceso que compensar,
// que es cuando puede hacer falta una cena ligera; al recargar el día vale lo anterior hasta que llega lo nuevo.
export function useReservedStock(day: DayState, householdId: string | null, userId: string | null, date: string): DayState {
  const now = useAppNow()
  const needed =
    day.status === 'ready' && userId !== null && date === todayISO(now) && detectExcess(day, userId, date, now) !== null
  const view = needed ? day : null
  const scope = `${householdId}|${userId}|${date}`
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    if (!view || !householdId || !userId) return
    let ignore = false
    const load = async () => {
      try {
        const { data } = await loadShoppingStatic(householdId, mondayOf(date), date, 'week')
        return data ? reservedStock(data, view, userId, date) : undefined
      } catch {
        return undefined
      }
    }
    void load().then((reserved) => {
      if (!ignore) setLoaded({ scope, reserved })
    })
    return () => {
      ignore = true
    }
  }, [view, householdId, userId, date, scope])

  const reserved = loaded?.scope === scope ? loaded.reserved : null
  return useMemo(() => (needed && day.status === 'ready' ? { ...day, reserved } : day), [needed, day, reserved])
}

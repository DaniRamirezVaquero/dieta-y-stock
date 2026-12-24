import { useEffect, useMemo, useState } from 'react'
import { fetchThawedItemIds } from '@/lib/thawedItems'
import { substitutedDinner } from './substitutedDinner'
import type { DayState } from './useDayPortions'

// La cena que quien mira cambia hoy por una ligera (issue 169): qué tocaba y qué había descongelado para ello.
export function useSubstitutedDinner(day: DayState, householdId: string | null, userId: string | null) {
  const found = useMemo(() => (day.status === 'ready' && userId ? substitutedDinner(day, userId) : null), [day, userId])
  const ids = found?.outside.map((item) => item.itemId).join('|') ?? ''
  const [thawed, setThawed] = useState<{ ids: string; items: string[] } | null>(null)

  useEffect(() => {
    if (!householdId || ids === '') return
    let ignore = false
    void fetchThawedItemIds(householdId, ids.split('|')).then((result) => {
      if (!ignore && result.data) setThawed({ ids, items: result.data })
    })
    return () => {
      ignore = true
    }
  }, [householdId, ids])

  return useMemo(() => {
    if (!found) return undefined
    const moved = new Set(thawed?.ids === ids ? thawed.items : [])
    return { original: found.original, thawed: [...new Set(found.outside.filter((item) => moved.has(item.itemId)).map((item) => item.name))] }
  }, [found, thawed, ids])
}

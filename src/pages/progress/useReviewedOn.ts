import { useEffect, useState } from 'react'
import { fetchProgressReviews } from '@/lib/progressReviews'

// Los días con «Cómo ha ido» guardado, solo de la propia persona. `null` mientras carga; si falla, ninguno.
export function useReviewedOn(householdId: string, userId: string, enabled: boolean): string[] | null {
  const [days, setDays] = useState<string[] | null>(enabled ? null : [])

  useEffect(() => {
    if (!enabled) return
    let active = true
    void fetchProgressReviews(householdId, userId)
      .then((result) => (result.data ?? []).map((item) => item.reviewedOn))
      .catch(() => [])
      .then((found) => {
        if (active) setDays(found)
      })
    return () => {
      active = false
    }
  }, [householdId, userId, enabled])

  return days
}

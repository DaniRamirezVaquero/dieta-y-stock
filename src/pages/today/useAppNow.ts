import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { dayClock, defaultDayCutoff } from '@/lib/dates'
import { fetchDayCutoff } from '@/lib/profiles'
import { useNow } from './useNow'

// Copia en el móvil para que la primera pintura de madrugada ya enseñe el día que toca.
const cacheKey = (userId: string) => `day-cutoff:${userId}`

const cached = (userId: string | null): string => (userId && localStorage.getItem(cacheKey(userId))) || defaultDayCutoff()

export const rememberDayCutoff = (userId: string, cutoff: string): void => localStorage.setItem(cacheKey(userId), cutoff)

// A qué hora empieza el día de quien tiene el móvil.
export function useDayCutoff(): string {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const userId = auth.status === 'signedIn' ? auth.session.user.id : null
  const [fetched, setFetched] = useState<{ userId: string; cutoff: string } | null>(null)

  useEffect(() => {
    if (!householdId || !userId) return
    let ignore = false
    // Si no carga, vale la copia del móvil o la hora por defecto.
    fetchDayCutoff(householdId, userId)
      .then(({ data }) => {
        if (ignore || data === null) return
        rememberDayCutoff(userId, data)
        setFetched({ userId, cutoff: data })
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [householdId, userId])

  return fetched && fetched.userId === userId ? fetched.cutoff : cached(userId)
}

// useNow, pero antes del corte es todavía el final del día anterior (ver dayClock).
export function useAppNow(): Date {
  const now = useNow()
  const cutoff = useDayCutoff()
  return useMemo(() => dayClock(now, cutoff), [now, cutoff])
}

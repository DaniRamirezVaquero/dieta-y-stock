import { useEffect, useState } from 'react'
import { fetchShakeMarks } from '@/lib/shakeMarks'

const NONE: ReadonlySet<string> = new Set()

// Se vuelve a leer al volver a la app: el botón «Tomado» se pulsa desde fuera.
export function useShakeMarks(householdId: string | null, date: string): ReadonlySet<string> {
  const [loaded, setLoaded] = useState<{ key: string; marks: ReadonlySet<string> } | null>(null)
  const key = `${householdId}|${date}`

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const load = () => void fetchShakeMarks(householdId, date).then((marks) => !ignore && setLoaded({ key, marks }))
    const onVisible = () => document.visibilityState === 'visible' && load()
    load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      ignore = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [householdId, date, key])

  return loaded?.key === key ? loaded.marks : NONE
}

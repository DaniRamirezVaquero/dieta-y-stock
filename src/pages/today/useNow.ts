import { useEffect, useState } from 'react'

const CLOCK_TICK_MS = 60_000

// La hora de ahora, al minuto y al volver a la pestaña: así «Ahora» y la fecha de hoy avanzan solos.
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const tick = () => setNow(new Date())
    const id = setInterval(tick, CLOCK_TICK_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

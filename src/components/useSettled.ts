import { useEffect, useState } from 'react'

// Tope de espera: una carga secundaria lenta no puede dejar la pantalla en el esqueleto.
export const SETTLE_CAP_MS = 2500

// Para pintar una pantalla de una vez (issue 354): los datos secundarios (avisos, pendientes) empujaban lo ya pintado si
// llegaban después. `true` cuando todo está (`ready`) o `SETTLE_CAP_MS` después de estar lo principal (`started`).
// Una vez asentada esa `key`, las recargas no vuelven al esqueleto.
export function useSettled(key: string, started: boolean, ready: boolean): boolean {
  const [settledKey, setSettledKey] = useState<string | null>(null)
  if (started && ready && settledKey !== key) setSettledKey(key)

  const waiting = started && !ready && settledKey !== key
  useEffect(() => {
    if (!waiting) return
    const timer = window.setTimeout(() => setSettledKey(key), SETTLE_CAP_MS)
    return () => window.clearTimeout(timer)
  }, [waiting, key])

  return started && (ready || settledKey === key)
}

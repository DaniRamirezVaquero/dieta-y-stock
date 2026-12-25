import { useEffect, useState } from 'react'
import { whenUncovered } from '@/lib/splash'

const seen = new Set<string>()

// true solo la primera vez que se enseña el contenido de una pantalla en esta sesión de la app: al volver no se repite.
export function useFirstLoad(screen: string, ready: boolean): boolean {
  const [first, setFirst] = useState(() => !seen.has(screen))
  useEffect(() => {
    if (!ready) return
    seen.add(screen)
    // Pasada la entrada, lo que aparezca después (buscar, filtrar) ya no se escalona.
    let timer: number | undefined
    const cancel = whenUncovered(() => {
      timer = window.setTimeout(() => setFirst(false), 700)
    })
    return () => {
      cancel()
      window.clearTimeout(timer)
    }
  }, [screen, ready])
  return first
}

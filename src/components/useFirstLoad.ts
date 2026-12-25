import { useEffect, useState } from 'react'

const seen = new Set<string>()

// true solo la primera vez que se enseña el contenido de una pantalla en esta sesión de la app: al volver no se repite.
export function useFirstLoad(screen: string, ready: boolean): boolean {
  const [first, setFirst] = useState(() => !seen.has(screen))
  useEffect(() => {
    if (!ready) return
    seen.add(screen)
    // Pasada la entrada, lo que aparezca después (buscar, filtrar) ya no se escalona.
    const timer = window.setTimeout(() => setFirst(false), 700)
    return () => window.clearTimeout(timer)
  }, [screen, ready])
  return first
}

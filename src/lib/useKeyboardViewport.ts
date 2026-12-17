import { useEffect, useState } from 'react'

export type KeyboardViewport = { bottom: number; height: number }

const ZOOM_THRESHOLD = 1.01

// Con el teclado en pantalla, lo que queda visible: cuánto tapa por abajo y el alto libre. null sin teclado o sin
// `visualViewport` (entonces mandan las unidades dvh del CSS). No se toca el `meta viewport`: movería la barra inferior.
export function useKeyboardViewport(enabled: boolean): KeyboardViewport | null {
  const [viewport, setViewport] = useState<KeyboardViewport | null>(null)

  useEffect(() => {
    const visual = window.visualViewport
    if (!enabled || !visual) return
    const read = () => {
      const bottom = Math.round(window.innerHeight - visual.height - visual.offsetTop)
      // Ampliar con los dedos también encoge lo visible: eso no es el teclado.
      const zoomed = (visual.scale ?? 1) > ZOOM_THRESHOLD
      setViewport(bottom > 0 && !zoomed ? { bottom, height: Math.round(visual.height) } : null)
    }
    read()
    visual.addEventListener('resize', read)
    visual.addEventListener('scroll', read)
    return () => {
      visual.removeEventListener('resize', read)
      visual.removeEventListener('scroll', read)
      setViewport(null)
    }
  }, [enabled])

  return viewport
}

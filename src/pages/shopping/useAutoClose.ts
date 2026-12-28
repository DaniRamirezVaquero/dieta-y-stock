import { useEffect, useRef, type RefObject } from 'react'

// Sin tocar ni escribir en el panel durante este tiempo, se oculta solo (el orden del aviso «hecho», NOTICE_MS).
export const PANEL_MS = 30000
const FIELDS = 'input, select, textarea'
// Lo que cuenta como «estar usándolo»: cada uno reinicia la cuenta.
const ACTIVITY = ['keydown', 'input', 'focusin', 'focusout', 'wheel', 'touchmove', 'click'] as const

// Cierra un panel abierto tras `PANEL_MS` sin interacción dentro de `box`. La cuenta se pausa mientras haya un campo
// enfocado, un dedo apoyado o `paused` (edición con cambios, guardado en curso, aviso por leer) y arranca al terminar.
// Cerrar por tiempo es solo presentación: nunca guarda ni descarta nada.
export function useAutoClose(box: RefObject<HTMLElement | null>, active: boolean, paused: boolean, onClose: () => void) {
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })

  useEffect(() => {
    const element = box.current
    if (!active || paused || !element) return
    let timer: number | undefined
    let touching = false
    const stop = () => window.clearTimeout(timer)
    const typing = () => {
      const focused = document.activeElement
      return focused instanceof Element && element.contains(focused) && focused.matches(FIELDS)
    }
    const restart = () => {
      stop()
      if (!touching && !typing()) timer = window.setTimeout(() => close.current(), PANEL_MS)
    }
    const press = () => {
      touching = true
      stop()
    }
    const release = () => {
      touching = false
      restart()
    }
    restart()
    element.addEventListener('pointerdown', press)
    document.addEventListener('pointerup', release)
    document.addEventListener('pointercancel', release)
    // El desplazamiento del propio panel no sube por el árbol: se oye en captura.
    element.addEventListener('scroll', restart, true)
    for (const type of ACTIVITY) element.addEventListener(type, restart)
    return () => {
      stop()
      element.removeEventListener('pointerdown', press)
      document.removeEventListener('pointerup', release)
      document.removeEventListener('pointercancel', release)
      element.removeEventListener('scroll', restart, true)
      for (const type of ACTIVITY) element.removeEventListener(type, restart)
    }
  }, [box, active, paused])
}

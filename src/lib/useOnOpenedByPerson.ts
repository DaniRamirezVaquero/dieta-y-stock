import { useEffect, useRef } from 'react'

// Para los paneles plegables cuyo estado se conserva (`usePersistedState`): ejecuta `onOpened` (llevar el foco, hacer
// scroll) solo cuando la persona abre el panel, no cuando ya venía abierto al montar (no tocar el foco ni el scroll de
// quien solo vuelve a la pantalla).
export function useOnOpenedByPerson(open: boolean, onOpened: () => void) {
  const restored = useRef(open)
  const callback = useRef(onOpened)
  useEffect(() => {
    callback.current = onOpened
  })
  useEffect(() => {
    if (!open) {
      restored.current = false
      return
    }
    if (restored.current) {
      restored.current = false
      return
    }
    callback.current()
  }, [open])
}

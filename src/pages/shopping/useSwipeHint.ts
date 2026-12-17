import { useState } from 'react'

export const SWIPE_HINT_KEY = 'app:shopping:swipeHintSeen'

function alreadySeen(): boolean {
  try {
    return localStorage.getItem(SWIPE_HINT_KEY) !== null
  } catch {
    // Sin almacenamiento (modo privado) la pista vuelve a salir: no estorba.
    return false
  }
}

// La pista del gesto: se enseña hasta que alguien desliza una fila por primera vez.
export function useSwipeHint(): { showHint: boolean; dismissHint: () => void } {
  const [seen, setSeen] = useState(alreadySeen)

  function dismissHint() {
    if (seen) return
    setSeen(true)
    try {
      localStorage.setItem(SWIPE_HINT_KEY, '1')
    } catch {
      // Igual que al leer: sin almacenamiento solo se oculta mientras dure la pantalla.
    }
  }

  return { showHint: !seen, dismissHint }
}

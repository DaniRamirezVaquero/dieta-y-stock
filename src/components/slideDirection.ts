import { useState } from 'react'

export type SlideDirection = 'forward' | 'back' | null

// Hacia dónde se ha movido algo ordenado (pestaña, día) desde la última vez. null = aún no se ha movido: la primera
// carga no se anima.
export function useSlideDirection(value: number | string): SlideDirection {
  const [state, setState] = useState<{ value: number | string; direction: SlideDirection }>({ value, direction: null })
  if (state.value !== value) setState({ value, direction: value > state.value ? 'forward' : 'back' })
  return state.direction
}

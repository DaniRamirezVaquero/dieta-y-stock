import { useSyncExternalStore } from 'react'

// Cada tamaño tiene su propia composición (no la del móvil estirada): tablet horizontal es la principal.
export type ReaderLayout = 'mobile' | 'portrait' | 'landscape' | 'desktop'
const TABLET_MIN = 720
const LANDSCAPE_MIN = 1000
const DESKTOP_MIN = 1360

export const layoutFor = (width: number): ReaderLayout =>
  width >= DESKTOP_MIN ? 'desktop' : width >= LANDSCAPE_MIN ? 'landscape' : width >= TABLET_MIN ? 'portrait' : 'mobile'

function subscribe(onChange: () => void) {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

export const useReaderLayout = (): ReaderLayout => useSyncExternalStore(subscribe, () => layoutFor(window.innerWidth))

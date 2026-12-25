import { useEffect, useRef, useSyncExternalStore } from 'react'
import { dataVersion, onDataChanged, watchWrites } from './dataCache'

// Cambia cuando hay datos nuevos o al volver a la app: como dependencia de una carga, la repite sin vaciar la pantalla.
export const useDataVersion = (): number => useSyncExternalStore(onDataChanged, dataVersion)

// Vuelve a cargar por detrás lo que ya se ve cuando hay datos nuevos. `refresh` solo debe aplicar lo cargado si
// `isCurrent()`: si entre medias se ha guardado algo (o la pantalla ya no está), manda lo que haya pintado ese guardado.
export function useBackgroundRefresh(refresh: (isCurrent: () => boolean) => void): void {
  const version = useDataVersion()
  const seen = useRef(version)
  const latest = useRef(refresh)
  useEffect(() => {
    latest.current = refresh
  })
  useEffect(() => {
    if (seen.current === version) return
    seen.current = version
    let mounted = true
    const { isCurrent } = watchWrites()
    latest.current(() => mounted && isCurrent())
    return () => {
      mounted = false
    }
  }, [version])
}

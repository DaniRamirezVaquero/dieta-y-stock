import { useEffect, useRef, type RefObject } from 'react'

// Una vez por día (y comida pedida) abierto, la pantalla empieza en la comida marcada. Sin animar: es el punto de partida, y un scroll
// suave se cortaría si llega contenido encima (pendientes, descongelar) mientras se mueve.
// `ready` espera a que el día y el horario propio estén cargados: si no, «Ahora» sería la de las horas por defecto.
// Después no se mueve más: si la hora avanza o se recarga el día, la pantalla no salta bajo el dedo.
export function useScrollToMeal(target: RefObject<HTMLElement | null>, ready: boolean, key: string) {
  const scrolledKey = useRef<string | null>(null)
  useEffect(() => {
    if (!ready || scrolledKey.current === key) return
    scrolledKey.current = key
    target.current?.scrollIntoView?.({ block: 'start', behavior: 'auto' })
  }, [ready, key, target])
}

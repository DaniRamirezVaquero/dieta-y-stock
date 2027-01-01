import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'

// Una vez por día (y comida pedida) abierto, la pantalla empieza en la comida marcada. Sin animar: es el punto de partida, y un scroll
// suave se cortaría si llega contenido encima (pendientes, descongelar) mientras se mueve.
// `ready` espera a que el día y el horario propio estén cargados: si no, «Ahora» sería la de las horas por defecto.
// Después no se mueve más: si la hora avanza o se recarga el día, la pantalla no salta bajo el dedo.
//
// Mientras carga, la tarjeta esqueleto de la comida estimada se desplaza a su sitio al montarse (la ref se
// invoca antes de pintar, sin flash): al llegar los datos la vista ya está donde toca y el scroll final solo
// corrige unos píxeles, también en useLayoutEffect para que ni en cargas rápidas se vea un frame arriba.
// Si la persona toca o hace scroll durante la carga, se cancela todo: no se la arrastra de donde está mirando.
// Sin comida marcada al llegar (no queda nada pendiente), se vuelve arriba si el esqueleto se había desplazado.
// `block`: tras confirmar, `nearest` mueve solo lo justo para que se vea el gesto.
export function useScrollToMeal(target: RefObject<HTMLElement | null>, ready: boolean, key: string, block: ScrollLogicalPosition = 'start') {
  const scrolledKey = useRef<string | null>(null)
  const cancelledKey = useRef<string | null>(null)
  const skeletonScrolled = useRef<string | null>(null)

  // Cancelación por interacción mientras el scroll final aún no ha ocurrido. No se escucha «scroll»:
  // el desplazamiento programático también lo dispara y se cancelaría a sí mismo.
  useLayoutEffect(() => {
    if (ready || scrolledKey.current === key) return
    const cancel = () => {
      cancelledKey.current = key
    }
    const options = { passive: true }
    window.addEventListener('touchmove', cancel, options)
    window.addEventListener('wheel', cancel, options)
    window.addEventListener('pointerdown', cancel, options)
    return () => {
      window.removeEventListener('touchmove', cancel)
      window.removeEventListener('wheel', cancel)
      window.removeEventListener('pointerdown', cancel)
    }
  }, [ready, key])

  // Ref de la tarjeta esqueleto estimada: al aparecer (pasado el umbral) ya nace desplazada a su sitio.
  // Si la estimación cambia durante la carga (llega el horario propio), la ref pasa a la nueva tarjeta y corrige.
  const skeletonCardRef = useCallback(
    (node: HTMLElement | null) => {
      if (!node || cancelledKey.current === key || scrolledKey.current === key) return
      skeletonScrolled.current = key
      node.scrollIntoView?.({ block: 'start', behavior: 'auto' })
    },
    [key],
  )

  useLayoutEffect(() => {
    if (!ready || scrolledKey.current === key) return
    scrolledKey.current = key
    if (cancelledKey.current === key) return
    if (target.current) target.current.scrollIntoView?.({ block, behavior: 'auto' })
    else if (skeletonScrolled.current === key) window.scrollTo?.({ top: 0, behavior: 'auto' })
  }, [ready, key, target, block])

  return skeletonCardRef
}

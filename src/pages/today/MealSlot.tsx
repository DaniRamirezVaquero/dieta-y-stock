import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { useHeightTransition } from '@/components/useHeightTransition'

// Lo que las comidas esperan al aviso al aligerar (issue 461).
const AFTER_NOTICE_MS = 160

type Render = (switched: boolean) => ReactNode

type Props = {
  // Quiénes se ven: al cambiar de vista no se espera.
  view: string
  // Quiénes la tienen aligerada, sustituida o quitada, separados por comas.
  lightKey: string
  // Quitada: se pinta con otra tarjeta, `DroppedMealCard`.
  dropped: boolean
  // `switched`: se ha pasado de una tarjeta a la otra estando a la vista.
  render: Render
}

const grew = (before: string, after: string): boolean => {
  const had = new Set(before.split(','))
  return after.split(',').some((id) => id !== '' && !had.has(id))
}

const isStill = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

// Mientras espera no se vuelve a pintar: se queda con lo de antes.
const Held = memo(
  function Held({ render, switched }: { render: Render; switched: boolean; frozen: boolean }) {
    return render(switched)
  },
  (_, next) => next.frozen,
)

// El sitio de una comida en «Hoy»: no se desmonta al quitarla o recuperarla, así su altura pasa de una a otra sin saltos.
// Al aligerar, sigue como estaba 160 ms para que empiece el aviso; al deshacer no espera.
export function MealSlot({ view, lightKey, dropped, render }: Props) {
  const [shown, setShown] = useState({ view, lightKey, dropped })
  const waiting = shown.view === view && grew(shown.lightKey, lightKey) && !isStill()
  if (!waiting && (shown.view !== view || shown.lightKey !== lightKey || shown.dropped !== dropped)) setShown({ view, lightKey, dropped })
  useEffect(() => {
    if (!waiting) return
    const timer = window.setTimeout(() => setShown({ view, lightKey, dropped }), AFTER_NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [waiting, view, lightKey, dropped])

  const visible = waiting ? shown.dropped : dropped
  const [initial] = useState(dropped)
  const [switched, setSwitched] = useState(false)
  if (visible !== initial && !switched) setSwitched(true)

  const node = useRef<HTMLDivElement>(null)
  useHeightTransition(node, String(visible), 300)
  return (
    <div ref={node}>
      <Held render={render} switched={switched} frozen={waiting} />
    </div>
  )
}

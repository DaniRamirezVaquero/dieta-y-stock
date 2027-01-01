import { Scale } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Appear } from '@/components/Appear'
import { formatDecimal } from '@/lib/decimal'
import { mealWithArticle } from '@/lib/dietLabels'
import type { Rebalance } from '@/lib/switchKcal'

// Se abre a la vez que se pliega la lista de opciones, para que la tarjeta no crezca y luego encoja.
const OPEN_MS = 120

const isStill = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

// «…, la merienda pasa de 364 a **345 kcal** y la cena, de 616 a 590.»
function Moves({ moves, name }: { moves: Rebalance['moves']; name?: string }) {
  return moves.map((move, index) => {
    const meal = mealWithArticle(move.meal)
    const last = index === moves.length - 1
    return (
      <span key={move.meal}>
        {index > 0 && (last ? ' y ' : ', ')}
        {index === 0 ? `${meal}${name ? ` de ${name}` : ''} pasa ` : `${meal}, `}
        de {formatDecimal(move.from, 0)} a{' '}
        <b className="font-bold whitespace-nowrap text-foreground">
          {formatDecimal(move.to, 0)}
          {index === 0 && ' kcal'}
        </b>
      </span>
    )
  })
}

// Issue 303: al cambiar de opción, qué otras comidas pendientes se han movido. `named`: en «Casa», de quién son.
export function RebalanceLine({ lines, named }: { lines: Rebalance[]; named: boolean }) {
  const [ready, setReady] = useState(() => lines.length > 0)
  const any = lines.length > 0
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(any), any && !isStill() ? OPEN_MS : 0)
    return () => window.clearTimeout(timer)
  }, [any])

  return (
    <Appear show={any && ready} slow className="-mt-2.5" innerClassName="pt-2.5">
      <div role="status" className="flex flex-col gap-1">
        {lines.map((line) => (
          <p key={line.userId} className="flex items-start gap-2 text-[13.5px] leading-snug tabular-nums text-muted-foreground">
            <Scale className="mt-px size-[18px] shrink-0" strokeWidth={1.9} aria-hidden />
            <span className="min-w-0 break-words">
              Para cuadrar el día, <Moves moves={line.moves} name={named ? line.name : undefined} />.
            </span>
          </p>
        ))}
      </div>
    </Appear>
  )
}

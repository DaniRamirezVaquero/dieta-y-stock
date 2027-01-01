import { useId, type ReactNode } from 'react'
import { ChevronDown, TriangleAlert } from 'lucide-react'
import { SwapContent } from '@/components/SwapContent'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { STRUCK } from './struck'

type Props = {
  expanded: boolean
  label: string
  // La comida que toca ahora: lleva «Ahora» junto a la hora, plegada o desplegada.
  isNow: boolean
  // null cuando no todos comen lo mismo: cada plato va en la fila de su persona y la cabecera se queda en la hora.
  title: string | null
  titleId?: string
  // El título puede ser un texto largo (la puntual sin nombre, #469): plegada se recorta a dos líneas.
  clampTitle?: boolean
  // Nadie de la casa que se ve comió este plato.
  struck?: boolean
  // La tarjeta acaba de quitarse o de recuperarse (issue 461): el tachado se funde al entrar ('in') o al salir ('out').
  strikeMotion?: 'in' | 'out'
  // Lo que faltó al confirmar, en una etiqueta corta (null si no faltó nada).
  missingBadge?: string | null
  // Id del cuerpo que abre y cierra; solo existe cuando la tarjeta está desplegada.
  controls: string
  onToggle: () => void
  // El «⋯», a la izquierda del chevron.
  menu?: ReactNode
}

const STRIKE_FADE = '[transition:text-decoration-color_280ms_ease-out,color_280ms_ease-out] motion-reduce:[transition:none]'
const STRIKE_MOTION = {
  in: cn(STRIKE_FADE, 'starting:decoration-transparent starting:text-foreground'),
  out: cn(STRIKE_FADE, 'line-through decoration-transparent starting:decoration-current starting:text-muted-foreground'),
}

// Cabecera de toda tarjeta de «Hoy», idéntica plegada y abierta: hora, título, el «⋯» y el chevron en la esquina.
// El botón cubre la cabecera entera sin envolver el título, que sigue siendo un encabezado.
export function MealToggle({ expanded, label, isNow, title, titleId, clampTitle = false, struck = false, strikeMotion, missingBadge = null, controls, onToggle, menu }: Props) {
  const labelId = useId()
  const ownTitleId = useId()
  const badgeId = useId()
  const headingId = titleId ?? ownTitleId
  return (
    <div className="relative flex items-start gap-1">
      <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-0.5">
        <span id={labelId} className="text-label tabular-nums text-muted-foreground">
          {label}
          {isNow && <span className="text-primary"> · Ahora</span>}
        </span>
        {title !== null && (
          <h2 id={headingId} className={cn('min-w-0 text-body font-[650] break-words', struck && STRUCK, strikeMotion && STRIKE_MOTION[strikeMotion])}>
            <SwapContent swapKey={title}>
              {/* En el hijo: el recorte cuenta las líneas del texto, no los huecos del cambio de contenido. */}
              {clampTitle && !expanded ? <span className="line-clamp-2">{title}</span> : title}
            </SwapContent>
          </h2>
        )}
        {missingBadge && (
          <Badge id={badgeId} variant="warning" className="mt-0.5 h-auto max-w-full self-start whitespace-normal py-0.5 text-left">
            <TriangleAlert strokeWidth={1.9} aria-hidden />
            {missingBadge}
          </Badge>
        )}
      </div>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={expanded ? controls : undefined}
        aria-label={expanded ? `Plegar ${label}` : undefined}
        aria-labelledby={expanded ? undefined : [labelId, title !== null && headingId, missingBadge && badgeId].filter(Boolean).join(' ')}
        aria-describedby={expanded && title !== null ? headingId : undefined}
        onClick={onToggle}
        className="absolute inset-0 rounded-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      />
      <div className="-mr-1 flex h-11 shrink-0 items-center">
        {menu && <div className="relative z-10">{menu}</div>}
        {/* Tocarlo también pliega y despliega: el toque lo atraviesa hasta el botón (girado se pinta por encima). */}
        <span className="flex w-7 justify-center">
          <ChevronDown
            className={cn('pointer-events-none size-5 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none', expanded && 'rotate-180')}
            strokeWidth={1.9}
            aria-hidden
          />
        </span>
      </div>
    </div>
  )
}

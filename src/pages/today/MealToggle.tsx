import type { ReactNode } from 'react'
import { ChevronDown, TriangleAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { PersonDot } from '@/components/PersonDot'
import type { UneatenMark } from '@/lib/mealConfirmationText'
import { cn } from '@/lib/utils'
import { UneatenBadge, UneatenLine, UneatenSeal } from './Uneaten'

type Props = {
  expanded: boolean
  label: string
  // La comida que toca ahora: lleva «Ahora» junto a la hora, plegada o desplegada.
  isNow: boolean
  dish: string
  // Cuando no todos comen lo mismo: el plato de cada persona, en lugar de los dos juntos.
  dishes?: { userId: string; name: string; person: 1 | 2; dish: string; struck?: boolean }[]
  // Nadie de quienes se ven la comió (todos fuera, sin registrar o saltada): terminada, con su sello y el plato tachado.
  uneaten?: UneatenMark | null
  // Lo mismo en una comida libre, que no cambia de estado (no es una comida «hecha»): plegada solo lleva la etiqueta.
  skipped?: UneatenMark['kind']
  // Confirmada, pero nadie de quienes se ven comió este plato (otra cosa o fuera con registro): el plato va tachado.
  struck?: boolean
  // Lo que faltó al confirmar, en una etiqueta corta (null si no faltó nada): no se pierde al plegar.
  missingBadge: string | null
  // Id del cuerpo que abre y cierra; solo existe cuando la tarjeta está desplegada.
  controls: string
  onToggle: () => void
  // Confirmada: el plato sigue a la vista al desplegarla (las filas de debajo llevan cada persona); `menu` es su «⋯».
  confirmed?: boolean
  menu?: ReactNode
  // Plegada, en «Casa» con alguien por confirmar: quién lo ha hecho ya.
  confirmedBy?: { userId: string; name: string; person: 1 | 2 }[]
}

// El plato que no se comió: se lee, pero ya no cuenta.
const STRUCK = 'text-muted-foreground line-through decoration-muted-foreground/80 decoration-[1.5px]'

// Cabecera de toda comida de «Hoy». Es un único botón, el mismo elemento plegada y desplegada, para que el foco no se
// pierda al pulsarlo: plegada deja la hora, el plato y el chevron; desplegada, solo la hora y el chevron.
export function MealToggle({ expanded, label, isNow, dish, dishes, uneaten = null, skipped, struck = false, missingBadge, controls, onToggle, confirmed = false, menu, confirmedBy = [] }: Props) {
  // Terminada, el plato sigue a la vista; confirmada con platos distintos, cada uno va en la fila de su persona.
  const showTitle = uneaten !== null || (confirmed ? !dishes : !expanded)
  // Sin comer, plegada, el «⋯» hace de única señal a la derecha (como en el boceto); sin él, queda el chevron.
  const showChevron = uneaten === null || expanded || !menu
  const toggle = (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      aria-label={expanded ? `Plegar ${label}` : undefined}
      onClick={onToggle}
      className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-inner text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
    >
      {uneaten && <UneatenSeal kind={uneaten.kind} />}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-label tabular-nums text-muted-foreground">
          {label}
          {isNow && <span className="text-primary"> · Ahora</span>}
        </span>
        {showTitle &&
          (dishes ? (
            <span className="flex flex-col gap-1.5 text-body font-[650]">
              {dishes.map((item) => (
                <span key={item.userId} className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0">
                    <PersonDot name={item.name} person={item.person} />
                  </span>
                  <span className={cn('min-w-0 font-normal', expanded ? 'break-words' : 'truncate', (uneaten || item.struck) && STRUCK)}>
                    {item.dish}
                  </span>
                </span>
              ))}
            </span>
          ) : (
            <span className={cn('min-w-0 text-body font-[650] break-words', confirmed && !expanded && 'line-clamp-2', (uneaten || struck) && STRUCK)}>
              {dish}
            </span>
          ))}
        {uneaten && <UneatenLine {...uneaten} />}
        {!expanded && confirmedBy.length > 0 && (
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-label font-normal text-muted-foreground">
            {confirmedBy.map((item) => (
              <span key={item.userId} aria-hidden className={cn('size-2 shrink-0 rounded-full', item.person === 1 ? 'bg-person-1' : 'bg-person-2')} />
            ))}
            <span className="min-w-0 break-words">
              {new Intl.ListFormat('es').format(confirmedBy.map((item) => item.name))} ya{' '}
              {confirmedBy.length === 1 ? 'ha' : 'han'} confirmado
            </span>
          </span>
        )}
        {!expanded && skipped && <UneatenBadge kind={skipped} className="mt-0.5 self-start" />}
        {!expanded && missingBadge && (
          <Badge variant="warning" className="mt-0.5 h-auto max-w-full self-start whitespace-normal py-0.5 text-left">
            <TriangleAlert strokeWidth={1.9} aria-hidden />
            {missingBadge}
          </Badge>
        )}
      </span>
      {showChevron && (
        <ChevronDown
          className={cn(
            'size-5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none',
            expanded && 'rotate-180',
            // Sin comer, la cabecera es alta: centrado quedaría suelto, por debajo del «⋯».
            uneaten && menu && 'mt-3 self-start',
          )}
          strokeWidth={1.9}
          aria-hidden
        />
      )}
    </button>
  )
  if (!menu) return toggle
  return (
    <div className={cn('flex gap-1', uneaten ? '-mr-2 items-start' : 'items-center')}>
      {toggle}
      {menu}
    </div>
  )
}

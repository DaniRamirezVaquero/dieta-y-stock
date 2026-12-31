import { ChevronDown, ChevronRight, ChevronUp, Clock } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { BackState } from '@/components/useBackTarget'
import type { StockQuantity } from '@/lib/stockView'
import { QuantityAmount } from './QuantityAmount'

const ROW =
  'flex min-h-14 w-full items-center gap-1.5 rounded-card px-3.5 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

type PackItemProps = {
  name: string
  // Corte del paquete de la carnicería.
  cut: string | null
  amount: StockQuantity
  urgent: boolean
  // La fila enlaza a la ficha del envase (`link`) o despliega su panel (`toggle`).
  link?: { to: string; state: BackState }
  toggle?: { expanded: boolean; onToggle: () => void }
  // Id del nombre y la cantidad, para que «Se acabó» diga de qué fila es.
  detailsId?: string
  // Lo que se ve siempre bajo la fila, también recogida («Se acabó»).
  footer?: ReactNode
  // Lo que se puede hacer con el envase sin salir; en una fila que se despliega, solo desplegada.
  children?: ReactNode
}

// Una fila por envase: cómo está y cuánto queda.
export function PackItem({ name, cut, amount, urgent, link, toggle, detailsId, footer, children }: PackItemProps) {
  const panelId = useId()
  const Chevron = link ? ChevronRight : toggle?.expanded ? ChevronUp : ChevronDown
  const content = (
    <>
      {urgent && <Clock className="size-[18px] shrink-0 text-warning" strokeWidth={1.9} aria-hidden />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-[650] break-words">{name}</span>
        {cut && <span className="text-label font-normal text-muted-foreground break-words">{cut}</span>}
      </span>
      {urgent && <span className="sr-only">Toca gastarlo</span>}
      <QuantityAmount quantity={amount} />
      <Chevron className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
    </>
  )
  return (
    <li data-pack className="flex flex-col border-b border-border last:border-b-0">
      {link ? (
        <Link id={detailsId} to={link.to} state={link.state} className={ROW}>
          {content}
        </Link>
      ) : (
        <button
          type="button"
          id={detailsId}
          aria-expanded={toggle?.expanded}
          aria-controls={toggle?.expanded ? panelId : undefined}
          onClick={toggle?.onToggle}
          className={ROW}
        >
          {content}
        </button>
      )}
      {footer && <div className="flex flex-col px-3.5 pb-1 empty:hidden">{footer}</div>}
      {(!toggle || toggle.expanded) && children && (
        <div id={panelId} className="flex flex-col gap-2 px-3.5 pb-3 empty:hidden">
          {children}
        </div>
      )}
    </li>
  )
}

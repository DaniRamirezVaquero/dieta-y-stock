import { Badge } from '@/components/ui/badge'
import { openDeadlineText, spoilState, startedText } from '@/lib/stockView'

type OpenedBadgeProps = {
  openedOn: string | null
  thawedOn?: string
  // `foods.open_days`: null = no caduca al abrirse.
  openDays: number | null
  today: string
  // Cuánto es lo abierto, cuando la fila suma además otros envases.
  amount?: string
}

// «Abierto hace 2 días» (o «Descongelado ayer») y, si el alimento se estropea abierto, su fecha límite. Solo es aviso (calabaza) cuando
// toca gastarlo ya: un abierto de despensa es un dato, no una urgencia.
export function OpenedBadge({ openedOn, thawedOn, openDays, today, amount }: OpenedBadgeProps) {
  const state = spoilState({ openedOn, thawedOn }, openDays, today)
  const opened = startedText({ openedOn, thawedOn }, today)
  const text = amount ? `${opened}: ${amount}` : opened
  return (
    // Con la cantidad no cabe en una línea a 390 px: puede partirse.
    <Badge
      variant={state.perishable && state.urgent ? 'warning' : 'default'}
      className={amount ? 'rounded-control text-left whitespace-normal' : undefined}
    >
      {state.deadline === null ? text : `${text} · ${openDeadlineText(state.deadline, today)}`}
    </Badge>
  )
}

import { Badge } from '@/components/ui/badge'
import { openDeadlineText, openedText, openState } from '@/lib/stockView'

type OpenedBadgeProps = {
  openedOn: string
  // `foods.open_days`: null = no caduca al abrirse.
  openDays: number | null
  today: string
}

// «Abierto hace 2 días» y, si el alimento se estropea abierto, su fecha límite. Solo es aviso (calabaza) cuando
// toca gastarlo ya: un abierto de despensa es un dato, no una urgencia.
export function OpenedBadge({ openedOn, openDays, today }: OpenedBadgeProps) {
  const state = openState(openedOn, openDays, today)
  const text = openedText(openedOn, today)
  return (
    <Badge variant={state.perishable && state.urgent ? 'warning' : 'default'}>
      {state.deadline === null ? text : `${text} · ${openDeadlineText(state.deadline, today)}`}
    </Badge>
  )
}

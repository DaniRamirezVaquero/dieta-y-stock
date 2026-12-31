import { CalendarCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { formatDayShort } from '@/lib/dates'
import type { DroppedChoice } from '@/lib/dietChoicesPlan'

const SHOWN_DATES = 3

// Etiqueta de una comida pre-marcada con lo elegido en «Plan».
export function PlanBadge() {
  return (
    <Badge className="max-w-full whitespace-normal">
      <CalendarCheck strokeWidth={1.9} aria-hidden />
      Como en Plan
    </Badge>
  )
}

function datesText(dates: string[]): string {
  const days = dates.slice(0, SHOWN_DATES).map((date) => formatDayShort(date).toLowerCase())
  const rest = dates.length - days.length
  if (rest > 0) return `${days.join(', ')} y ${rest} más`
  return days.length === 1 ? days[0] : `${days.slice(0, -1).join(', ')} y ${days.at(-1)}`
}

// Debajo de la comida: lo que está elegido en «Plan» y cambiaría al guardar.
export function DroppedNote({ dropped }: { dropped: DroppedChoice[] }) {
  if (dropped.length === 0) return null
  return (
    <div role="status" className="flex flex-col gap-1">
      {dropped.map(({ name, dates }) => (
        <p key={name} className="rounded-inner bg-warning-soft px-3 py-2 text-label font-normal break-words text-warning-foreground tabular-nums">
          En Plan tienes «{name}» ({datesText(dates)}). Al guardar, {dates.length === 1 ? 'ese día' : 'esos días'} cambiará
          {dates.length === 1 ? '' : 'n'}.
        </p>
      ))}
    </div>
  )
}

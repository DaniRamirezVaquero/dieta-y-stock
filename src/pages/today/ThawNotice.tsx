import { Snowflake } from 'lucide-react'
import { Fold } from '@/components/Fold'
import type { LeavingRow } from '@/components/useLeaving'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { ThawReminder } from '@/lib/thawReminders'
import { ThawRow, type ThawMovedRow } from './ThawRow'

function whenText(reminder: ThawReminder, today: string): string {
  return `${MEAL_LABEL[reminder.meal].toLowerCase()} de ${reminder.date === today ? 'hoy' : 'mañana'}`
}

type Props = {
  rows: LeavingRow<ThawReminder>[]
  today: string
  householdId: string
  onMoved: (moved: ThawMovedRow) => void
  onGone: (...keys: string[]) => void
  undone: number
  // Toda la lista se está plegando: las tarjetas se van con ella.
  leaving: boolean
}

// Lista de lo que hay que sacar del congelador, un recipiente por día. Al moverlo el stock cambia y la fila se pliega;
// con la última de un día, su tarjeta. La calabaza queda solo en el copo.
export function ThawNotice({ rows, today, householdId, onMoved, onGone, undone, leaving }: Props) {
  const groups = [
    { title: 'Para hoy', items: rows.filter((row) => row.item.date === today) },
    { title: 'Para mañana: sácalo esta noche', items: rows.filter((row) => row.item.date !== today) },
  ].filter((group) => group.items.length > 0)

  return (
    <>
      {groups.map((group) => {
        const groupLeaving = group.items.every((row) => row.leaving)
        const keys = group.items.map((row) => row.key)
        return (
          <Fold
            key={group.title}
            out={groupLeaving && !leaving}
            enter={group.items.every((row) => row.enter)}
            onGone={() => onGone(...keys)}
            innerClassName="pt-2"
          >
            <div className="rounded-card bg-card px-3 py-2.5 shadow-recipiente dark:ring-1 dark:ring-border">
              <strong className="flex items-center gap-2 text-label">
                <Snowflake className="size-5 shrink-0 text-warning" strokeWidth={1.9} aria-hidden />
                {group.title}
              </strong>
              <ul className="flex flex-col">
                {group.items.map((row) => (
                  <ThawRow
                    key={row.key}
                    reminder={row.item}
                    when={whenText(row.item, today)}
                    householdId={householdId}
                    onMoved={onMoved}
                    leaving={row.leaving && !groupLeaving && !leaving}
                    enter={row.enter}
                    undone={undone}
                    onGone={() => onGone(row.key)}
                  />
                ))}
              </ul>
            </div>
          </Fold>
        )
      })}
    </>
  )
}

import { Snowflake } from 'lucide-react'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { ThawReminder } from '@/lib/thawReminders'
import { ThawRow } from './ThawRow'

function whenText(reminder: ThawReminder, today: string): string {
  return `${MEAL_LABEL[reminder.meal].toLowerCase()} de ${reminder.date === today ? 'hoy' : 'mañana'}`
}

type Props = { reminders: ThawReminder[]; today: string; householdId: string; onMoved: (name: string) => void }

// Lista de lo que hay que sacar del congelador, un recipiente por día. Al moverlo (aquí o desde Stock) el stock cambia
// y la fila desaparece sola. La calabaza queda solo en el copo.
export function ThawNotice({ reminders, today, householdId, onMoved }: Props) {
  const groups = [
    { title: 'Para hoy', items: reminders.filter((reminder) => reminder.date === today) },
    { title: 'Para mañana: sácalo esta noche', items: reminders.filter((reminder) => reminder.date !== today) },
  ].filter((group) => group.items.length > 0)

  return (
    <>
      {groups.map((group) => (
        <div key={group.title} className="rounded-card bg-card px-3 py-2.5 shadow-recipiente dark:ring-1 dark:ring-border">
          <strong className="flex items-center gap-2 text-label">
            <Snowflake className="size-5 shrink-0 text-warning" strokeWidth={1.9} aria-hidden />
            {group.title}
          </strong>
          <ul className="flex flex-col divide-y divide-border">
            {group.items.map((reminder) => (
              <ThawRow
                key={`${reminder.kind}-${reminder.id}`}
                reminder={reminder}
                when={whenText(reminder, today)}
                householdId={householdId}
                onMoved={onMoved}
              />
            ))}
          </ul>
        </div>
      ))}
    </>
  )
}

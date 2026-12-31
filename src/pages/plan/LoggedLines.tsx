import { PersonDot } from '@/components/PersonDot'
import type { LoggedLine } from '@/lib/planDone'
import type { PlanPerson } from '@/lib/planWeek'

// Lo apuntado de cada persona en una comida de «Plan».
export function LoggedLines({ lines, people }: { lines: LoggedLine[]; people: PlanPerson[] }) {
  if (lines.length === 0) return null
  return (
    <ul className="flex flex-col gap-1">
      {lines.map((line) => {
        const person = people.find((candidate) => candidate.userId === line.userId)
        if (!person) return null
        return (
          <li key={line.userId} className="flex flex-wrap items-baseline gap-x-1.5 text-notice text-muted-foreground tabular-nums">
            <PersonDot name={person.name} person={person.person} />
            <span className="min-w-0 break-words">· {line.text}</span>
          </li>
        )
      })}
    </ul>
  )
}

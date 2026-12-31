import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { whenLabel, type FoodUseRow as Row } from '@/lib/foodUses'
import { formatDecimal } from '@/lib/decimal'
import { cn } from '@/lib/utils'
import { planDayPath } from '@/routes/paths'

// Una comida en la que sale un alimento: cuándo, plato, cuánto de cada persona y el total. Entera lleva a ese día en
// «Plan» (la usan la ficha de Stock y el buscador del plan).
export function FoodUseRow({ row, today, label, when }: { row: Row; today: string; label?: string; when?: string }) {
  const people = row.people.filter((person) => person.grams !== null)
  return (
    <li className="border-t border-border first:border-t-0">
      <Link to={planDayPath(row.date, row.meal)} className="flex min-h-14 items-center gap-2.5 px-3.5 py-2.5">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-[650] tabular-nums">{when ?? whenLabel(row, today)}</span>
          <span className="break-words">{row.dish}</span>
          {label && <span className="text-label text-muted-foreground">{label}</span>}
          {people.length > 0 && (
            <span className="flex flex-wrap gap-x-3 text-label font-normal text-muted-foreground tabular-nums">
              {people.map((person) => (
                <span key={person.userId} className="inline-flex min-w-0 items-center gap-1.5">
                  <span aria-hidden className={cn('size-2 shrink-0 rounded-full', person.person === 1 ? 'bg-person-1' : 'bg-person-2')} />
                  <span className="min-w-0 break-words">
                    {person.name} {formatDecimal(Math.round(person.grams ?? 0), 0)} g
                  </span>
                </span>
              ))}
            </span>
          )}
          {row.notes.map((note) => (
            <span key={note} className="text-label font-normal text-muted-foreground">
              {note}
            </span>
          ))}
        </span>
        {row.total === null ? (
          <span className="shrink-0 font-[650] text-muted-foreground">A gusto</span>
        ) : (
          <span className="shrink-0 text-[17px] font-bold whitespace-nowrap tabular-nums">
            {formatDecimal(Math.round(row.total), 0)}
            <small className="text-label font-semibold text-muted-foreground"> g</small>
          </span>
        )}
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      </Link>
    </li>
  )
}

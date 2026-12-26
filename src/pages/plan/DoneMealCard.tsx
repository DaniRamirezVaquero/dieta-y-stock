import { Check, Pencil } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { PersonDot } from '@/components/PersonDot'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { DoneMeal } from '@/lib/planDone'
import type { PlannedMeal } from '@/lib/planResolve'
import type { PlanPerson } from '@/lib/planWeek'
import { todayPath } from '@/routes/paths'
import { formatDayInline } from '@/lib/dates'

type Props = {
  meal: PlannedMeal
  people: PlanPerson[]
  done: DoneMeal
  today: string
  // «Dieta anterior», «Tanda».
  badges?: ReactNode
}

// Lo pasado y lo confirmado: se ve terminado y no se edita aquí; para corregirlo se abre «Hoy» en ese día.
export function DoneMealCard({ meal, people, done, today, badges }: Props) {
  return (
    <Card className="gap-2 bg-secondary shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 text-section">{MEAL_LABEL[meal.meal]}</h3>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {badges}
          {done.badge && (
            <Badge className="bg-card">
              {done.badge === 'Confirmada' && <Check aria-hidden />}
              {done.badge}
            </Badge>
          )}
        </div>
      </div>
      <p className="text-body font-[650] break-words">{meal.option?.name ?? 'Comida libre'}</p>
      {done.lines.length > 0 && (
        <ul className="flex flex-col gap-1">
          {done.lines.map((line) => {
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
      )}
      {done.action && (
        <Button asChild variant="ghost" className="-my-1 h-11 self-start px-0.5 text-primary hover:text-primary">
          <Link
            to={todayPath(meal.date, today, meal.meal, 'house')}
            aria-label={`${done.action}: ${MEAL_LABEL[meal.meal].toLowerCase()} del ${formatDayInline(meal.date)}`}
          >
            <Pencil strokeWidth={1.9} aria-hidden />
            {done.action}
          </Link>
        </Button>
      )}
    </Card>
  )
}

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { remainingDates, runOn, type AwayRun } from '@/lib/planAway'
import type { PlannedMeal } from '@/lib/planResolve'
import type { PlanPerson } from '@/lib/planWeek'
import { cn } from '@/lib/utils'
import { exceptMealsText, spanText } from './planText'

type AwayBlockProps = {
  date: string
  today: string
  runs: AwayRun[]
  people: PlanPerson[]
  // Las comidas de ese día: para decir cuáles sí hace en casa.
  meals: PlannedMeal[]
  onRemove: (person: PlanPerson, dates: string[]) => void
}

// Quién falta el día que se mira, hasta cuándo y cómo quitarlo. Sin nadie (o en un día pasado) no sale nada.
export function AwayBlock({ date, today, runs, people, meals, onRemove }: AwayBlockProps) {
  if (date < today) return null
  const away = people.flatMap((person) => {
    const run = runOn(runs, person.userId, date)
    return run ? [{ person, run }] : []
  })
  if (away.length === 0) return null

  return (
    <Card className="gap-3">
      {away.map(({ person, run }) => {
        const left = remainingDates(run, today)
        const started = run.from < today
        const home = meals.filter((meal) => !meal.awayUserIds.includes(person.userId)).map((meal) => meal.meal)
        const span = spanText(run.from, run.to)
        const many = started ? `Quitar los ${left.length} días que quedan` : `Quitar los ${left.length} días`
        return (
          <section key={person.userId} className="flex flex-col gap-2.5 not-first:border-t not-first:border-border not-first:pt-3">
            <div className="flex flex-col gap-1">
              <p className="flex items-start gap-2 text-body font-[650]">
                <span aria-hidden className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', person.person === 1 ? 'bg-person-1' : 'bg-person-2')} />
                <span className="min-w-0 break-words">{person.name} está fuera</span>
              </p>
              <p className="pl-[18px] text-label font-normal text-muted-foreground tabular-nums">
                {span.charAt(0).toUpperCase() + span.slice(1)}
                {home.length > 0 && <span className="block">{exceptMealsText(home)}</span>}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-auto min-w-0 flex-1 basis-0 py-2 whitespace-normal"
                aria-label={`Quitar este día: ${person.name}`}
                onClick={() => onRemove(person, [date])}
              >
                Quitar este día
              </Button>
              {left.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-w-0 flex-1 basis-0 py-2 whitespace-normal"
                  aria-label={`${many}: ${person.name}`}
                  onClick={() => onRemove(person, left)}
                >
                  {many}
                </Button>
              )}
            </div>
          </section>
        )
      })}
    </Card>
  )
}

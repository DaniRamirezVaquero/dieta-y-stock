import { Fragment } from 'react'
import { Button } from '@/components/ui/button'
import { remainingDates, runDates, type AwayRun } from '@/lib/planAway'
import type { PlanPerson } from '@/lib/planWeek'
import { cn } from '@/lib/utils'
import { daysCountText, shortSpanText } from './planText'

type MarkedAwayListProps = {
  runs: AwayRun[]
  people: PlanPerson[]
  today: string
  busy: boolean
  onRemove: (person: PlanPerson, dates: string[]) => void
}

// «Ya marcadas»: cada tramo que aún no ha terminado, con su «Quitar».
export function MarkedAwayList({ runs, people, today, busy, onRemove }: MarkedAwayListProps) {
  const rows = runs.flatMap((run) => {
    const person = people.find((candidate) => candidate.userId === run.userId)
    const left = remainingDates(run, today)
    return person && left.length > 0 ? [{ run, person, left }] : []
  })
  if (rows.length === 0) return null

  return (
    <section className="flex flex-col gap-2 border-b border-border pt-1 pb-3">
      <h3 className="text-label">Ya marcadas</h3>
      {rows.map(({ run, person, left }, index) => {
        const when = `${shortSpanText(run.from, run.to)} · ${daysCountText(runDates(run).length, left.length)}`
        return (
          <Fragment key={`${run.userId}|${run.from}`}>
            {index > 0 && <div aria-hidden className="h-px bg-border" />}
            <div className="flex min-h-13 items-center gap-3">
              <p className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-start gap-2 text-body font-[650]">
                  <span aria-hidden className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', person.person === 1 ? 'bg-person-1' : 'bg-person-2')} />
                  <span className="min-w-0 break-words">{person.name}</span>
                </span>
                <span className="pl-[18px] text-label font-normal text-muted-foreground tabular-nums">{when}</span>
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                aria-label={`Quitar la ausencia de ${person.name}: ${when}`}
                onClick={() => onRemove(person, left)}
              >
                Quitar
              </Button>
            </div>
          </Fragment>
        )
      })}
    </section>
  )
}

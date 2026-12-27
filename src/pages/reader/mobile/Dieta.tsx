import { Shuffle } from 'lucide-react'
import { targetLine, dietDates, dietHeadline, dietView, type MealCard } from '@/lib/readerView'
import type { ReaderReport } from '@/lib/readerReport'
import { ExcludedList } from '../shared/ExcludedList'
import { MenuWeeks } from './MenuWeeks'
import { Card, Empty, Title } from './ui'

const offPlan = ({ count }: MealCard) => count.meals - count.onPlan

function insteadText({ instead, skipped }: MealCard): string {
  const parts = instead.length > 0 ? [`${instead.join(', ')}.`] : []
  if (skipped > 0) parts.push(skipped === 1 ? 'Una vez se la saltó.' : `${skipped} veces se la saltó.`)
  return parts.join(' ')
}

function optionsText({ options }: MealCard): string {
  if (options.length === 0) return 'Sin apuntar según el plan'
  if (options.length === 1) return options[0].name
  return options.map((option) => `${option.name} (${option.times})`).join(' o ')
}

export function Dieta({ report, onDay }: { report: ReaderReport; onDay: (day: string) => void }) {
  const view = dietView(report)
  if (!view) return <Empty title="Aún no ha importado ninguna dieta" text={`Cuando ${report.person.name} importe la que le has pautado, verás aquí su menú.`} />
  const diet = report.diets.find((item) => item.id === report.menu?.dietId) ?? report.diets[report.diets.length - 1]
  const cards = [...view.cards].sort((a, b) => offPlan(b) - offPlan(a))
  return (
    <>
      <Title sub={diet ? `${diet.name}, ${dietDates(diet, report.today)}` : undefined}>{dietHeadline(report)}</Title>
      {targetLine(report.target) && <p className="px-0.5 text-[13.5px] font-[650] tabular-nums">{targetLine(report.target)}</p>}
      {(report.exclusions?.length ?? 0) > 0 && (
        <Card className="py-2.5">
          <ExcludedList report={report} />
        </Card>
      )}
      {cards.length > 0 && (
        <Card className="py-[5px]">
          <ul className="divide-y divide-border">
            {cards.map((card) => {
              const instead = insteadText(card)
              return (
                <li key={card.meal} className="py-1.5">
                  <div className="grid grid-cols-[92px_minmax(0,1fr)_auto] items-baseline gap-1.5 text-[13.5px] leading-[1.3]">
                    <h2 className="font-[650]">{card.label}</h2>
                    <span className="[overflow-wrap:anywhere]">{optionsText(card)}</span>
                    <span className="text-[13px] text-muted-foreground tabular-nums">
                      <b className="text-foreground">{card.count.onPlan}</b> de {card.count.meals}
                    </span>
                  </div>
                  {instead && (
                    <p className="flex gap-1.5 pt-[3px] text-[13px] leading-[1.3] text-warning-foreground">
                      <Shuffle className="mt-0.5 size-3.5 flex-none" aria-hidden />
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        <span className="sr-only">En su lugar: </span>
                        {instead}
                      </span>
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      )}
      {view.weeks.length > 0 && <MenuWeeks weeks={view.weeks} onDay={onDay} />}
    </>
  )
}

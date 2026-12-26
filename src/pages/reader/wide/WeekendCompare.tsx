import { averagedText, daysSummary, planPct, weekendHeadline, type PlanCount } from '@/lib/readerView'
import type { ReaderReport } from '@/lib/readerReport'
import type { Macros } from '@/lib/nutrition'
import { whole } from './format'
import { Card, CardTitle, Muted } from './ui'

const ROWS: ReadonlyArray<{ key: keyof Macros; label: string; unit: string }> = [
  { key: 'kcal', label: 'Kcal', unit: '' },
  { key: 'protein', label: 'Proteína', unit: ' g' },
  { key: 'carbs', label: 'Hidratos', unit: ' g' },
  { key: 'fat', label: 'Grasa', unit: ' g' },
]
const COLUMNS = 'grid grid-cols-[70px_64px_64px_minmax(0,1fr)_52px] items-center gap-x-1'
// El objetivo cae a un tercio; cada punto porcentual de diferencia son 1,5 del ancho.
const position = (value: number, target: number) => Math.min(98, Math.max(2, 100 / 3 + (value / target - 1) * 150))

const countText = (count: PlanCount) => `${count.onPlan} de ${count.meals} comidas`
const pctText = (count: PlanCount) => `${planPct(count)} %`

export function WeekendCompare({ report }: { report: ReaderReport }) {
  const summary = daysSummary(report)
  const { weekdays, weekend, target } = summary
  const parts = [
    ...(weekdays.meals > 0 ? [`${countText(weekdays)} de lunes a viernes (${pctText(weekdays)})`] : []),
    ...(weekend.meals > 0 ? [`${weekend.onPlan} de ${weekend.meals} en fin de semana (${pctText(weekend)})`] : []),
  ]
  return (
    <Card className="flex flex-col gap-2.5">
      <div>
        <CardTitle>{weekendHeadline(summary) ?? 'Entre semana y fin de semana'}</CardTitle>
        {parts.length > 0 && <Muted className="mt-1">Según el plan: {parts.join(' y ')}</Muted>}
        <Muted className="mt-1">{averagedText(summary)}</Muted>
      </div>
      <div className="mt-auto">
        <div aria-hidden className={`${COLUMNS} pb-1 text-[13px] text-muted-foreground`}>
          <span />
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full border-[2.5px] border-primary bg-card" />L a V
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-primary" />S y D
          </span>
          <span className="pl-[25%]">Objetivo</span>
          <span className="text-right">Al día</span>
        </div>
        <ul className="divide-y border-t">
          {ROWS.map(({ key, label, unit }) => {
            const a = weekdays.average?.[key] ?? null
            const b = weekend.average?.[key] ?? null
            const goal = target?.[key] ?? null
            const left = a !== null && goal ? position(a, goal) : null
            const right = b !== null && goal ? position(b, goal) : null
            return (
              <li key={key} className={`${COLUMNS} h-[33px]`}>
                <span className="text-sm font-[650]">{label}</span>
                <span className="text-body font-semibold tabular-nums">
                  <span className="sr-only">Lunes a viernes: </span>
                  {whole(a)}
                  {a !== null && unit}
                </span>
                <span className="text-body font-bold tabular-nums">
                  <span className="sr-only">Sábado y domingo: </span>
                  {whole(b)}
                  {b !== null && unit}
                </span>
                <span aria-hidden className="relative block h-[33px]">
                  {goal !== null && <span className="absolute inset-y-0 left-1/3 border-l-[1.5px] border-dashed border-muted-foreground" />}
                  {left !== null && right !== null && <span style={{ left: `${Math.min(left, right)}%`, width: `${Math.abs(right - left)}%` }} className="absolute top-4 h-0.5 bg-field-border" />}
                  {left !== null && <span style={{ left: `${left}%` }} className="absolute top-[11px] size-3 -translate-x-1/2 rounded-full border-[2.5px] border-primary bg-card" />}
                  {right !== null && <span style={{ left: `${right}%` }} className="absolute top-[11px] size-3 -translate-x-1/2 rounded-full bg-primary" />}
                </span>
                <span className="text-right text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
                  <span className="sr-only">Objetivo: </span>
                  {whole(goal)}
                  {goal !== null && unit}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    </Card>
  )
}

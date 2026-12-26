import { averagedText, weekendHeadline, type DaysSummary } from '@/lib/readerView'
import type { Macros } from '@/lib/nutrition'
import { cn } from '@/lib/utils'
import { int } from './format'
import { Card } from './ui'

const ROWS: ReadonlyArray<{ key: keyof Macros & ('kcal' | 'protein' | 'carbs' | 'fat'); label: string; unit: string }> = [
  { key: 'kcal', label: 'Kcal', unit: '' },
  { key: 'protein', label: 'Proteína', unit: ' g' },
  { key: 'carbs', label: 'Hidratos', unit: ' g' },
  { key: 'fat', label: 'Grasa', unit: ' g' },
]
const COLS = 'grid grid-cols-[62px_44px_44px_minmax(0,1fr)_48px] items-center gap-x-1'
// Dónde cae el objetivo y cuánto se separa cada punto, en % del ancho del dibujo.
const CENTER = 34
const SPAN = 150
const position = (value: number, target: number) => Math.min(95, Math.max(5, CENTER + (value / target - 1) * SPAN))

const Dot = ({ filled, left }: { filled: boolean; left?: number }) => (
  <span aria-hidden className={cn('size-2.5 flex-none rounded-full border-2 border-primary', filled ? 'bg-primary' : 'bg-card', left !== undefined && 'absolute top-1.5 -ml-[5px]')} style={left === undefined ? undefined : { left: `${left}%` }} />
)

export function WeekendCard({ summary }: { summary: DaysSummary }) {
  const headline = weekendHeadline(summary)
  const week = summary.weekdays.average
  const weekend = summary.weekend.average
  const { target } = summary
  if (!headline || !week || !weekend) return null
  return (
    <Card>
      <h2 className="mb-1 text-base leading-tight font-bold text-balance">{headline}</h2>
      <p className="mb-1 text-xs leading-tight text-muted-foreground tabular-nums">{averagedText(summary)}</p>
      <div role="table" aria-label="Media entre semana y fin de semana">
        <div role="row" className={cn(COLS, 'h-[18px] text-xs text-muted-foreground')}>
          <span role="columnheader" aria-label="Medida" />
          <span role="columnheader" className="flex items-center gap-1">
            <Dot filled={false} />L a V
          </span>
          <span role="columnheader" className="flex items-center gap-1">
            <Dot filled />S y D
          </span>
          <span />
          <span role="columnheader" className="text-right">
            {target ? 'Objetivo' : ''}
          </span>
        </div>
        {ROWS.map(({ key, label, unit }) => (
          <div role="row" key={key} className={cn(COLS, 'h-[22px] border-t border-border tabular-nums')}>
            <span role="rowheader" className="text-[13.5px] font-[650]">
              {label}
            </span>
            <span role="cell" className="text-sm font-semibold">
              {int(week[key])}
            </span>
            <span role="cell" className="text-sm font-[750]">
              {int(weekend[key])}
            </span>
            <span aria-hidden className="relative block h-[22px]">
              {target && target[key] > 0 && (
                <>
                  <span className="absolute inset-y-0 border-l-[1.5px] border-dashed border-muted-foreground" style={{ left: `${CENTER}%` }} />
                  <span
                    className="absolute top-2.5 h-0.5 bg-field-border"
                    style={{ left: `${Math.min(position(week[key], target[key]), position(weekend[key], target[key]))}%`, width: `${Math.abs(position(week[key], target[key]) - position(weekend[key], target[key]))}%` }}
                  />
                  <Dot filled={false} left={position(week[key], target[key])} />
                  <Dot filled left={position(weekend[key], target[key])} />
                </>
              )}
            </span>
            <span role="cell" className="text-right text-[13px] whitespace-nowrap text-muted-foreground">
              {target ? `${int(target[key])}${unit}` : ''}
            </span>
          </div>
        ))}
      </div>
    </Card>
  )
}

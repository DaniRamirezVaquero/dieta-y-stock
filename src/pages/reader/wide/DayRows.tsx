import { formatSigned } from '@/lib/decimal'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { ReaderReport } from '@/lib/readerReport'
import { daysSummary, isWeekend, kcalGap, longDate, lowProtein } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { MARKS } from '../shared/marks'
import { dayInitial, dayLabel, dayNumber, lastMeasurementOn, mealsOf, num, whole } from './format'
import { Chip, FOCUS } from './ui'

// Tablet vertical: un día por fila, con las comidas en columnas y la barra de kcal en horizontal.
const BASE = 40

export function DayRows({ report, selected, onPick }: { report: ReaderReport; selected: string | null; onPick: (date: string) => void }) {
  const { days } = report
  const meals = mealsOf(days)
  const summary = daysSummary(report)
  const gaps = days.flatMap((day) => kcalGap(day) ?? [])
  const scale = Math.min(0.00074, (100 - BASE - 2) / 100 / Math.max(1, ...gaps), BASE / 100 / Math.max(1, ...gaps.map((gap) => -gap)))
  const template = { gridTemplateColumns: `66px repeat(${meals.length}, minmax(0, 1fr)) 46px minmax(120px, 158px) 52px 48px` }
  const head = 'text-[12.5px] leading-tight font-[650] text-muted-foreground'
  const lastWeight = report.measurements.filter((item) => days.length > 0 && item.day >= days[0].date).at(-1)
  return (
    <div>
      <div style={template} className="grid h-8 items-center">
        <span className={cn(head, 'capitalize')}>{days.length > 0 ? longDate(days[days.length - 1].date).split(' ')[2] : ''}</span>
        {meals.map((meal) => (
          <span key={meal} className={cn(head, 'text-center')}>
            {MEAL_LABEL[meal]}
          </span>
        ))}
        <span className={cn(head, 'text-center')}>Extra</span>
        <span className={cn(head, 'pl-2')}>Kcal{summary.target ? `, objetivo ${whole(summary.target.kcal)}` : ''}</span>
        <span className={cn(head, 'text-center')}>Proteína</span>
        <span className={cn(head, 'text-right')}>Peso</span>
      </div>
      {days.map((day) => {
        const on = day.date === selected
        const gap = kcalGap(day)
        const width = gap === null ? 0 : Math.abs(gap) * scale * 100
        const weight = lastMeasurementOn(report, day.date)
        return (
          <button
            key={day.date}
            type="button"
            style={template}
            aria-label={`${dayLabel(day)}. Ver qué comió`}
            aria-pressed={on}
            onClick={() => onPick(day.date)}
            className={cn('grid h-11 w-full items-center rounded-[10px]', FOCUS, 'focus-visible:-outline-offset-2', isWeekend(day.date) && 'bg-secondary/60', on && 'inset-ring-2 inset-ring-primary')}
          >
            <span className="flex items-center gap-2 pl-2.5 text-body font-bold tabular-nums">
              <span className="w-3 text-[13px] font-medium text-muted-foreground">{dayInitial(day.date)}</span>
              {dayNumber(day.date)}
            </span>
            {meals.map((meal) => {
              const state = day.meals.find((item) => item.meal === meal)?.state ?? 'none'
              const mark = MARKS[state]
              const Icon = mark.icon
              return (
                <span key={meal} aria-hidden data-state={state} className="flex h-[42px] items-center justify-center">
                  <span className={cn('flex h-9 w-[88%] max-w-[58px] items-center justify-center rounded-[9px]', mark.cell, state === 'free' && 'bg-card')}>{mark.showIconInCell && <Icon className="size-[17px]" />}</span>
                </span>
              )
            })}
            <span className="flex justify-center">{day.extras.length > 0 && <Chip state="extra" size="h-[34px] w-10" />}</span>
            <span aria-hidden className="relative block h-10">
              {gap !== null ? (
                <>
                  <span style={{ left: `${gap >= 0 ? BASE : BASE - width}%`, width: `${Math.max(1.5, width)}%` }} className={cn('absolute top-[13px] h-3.5 bg-primary', gap >= 0 ? 'rounded-r' : 'rounded-l')} />
                  <span className="absolute top-[11px] right-1 text-[13px] leading-[18px] font-[650] tabular-nums">{formatSigned(gap, 0)}</span>
                </>
              ) : (
                <span className="absolute top-[11px] right-1 text-[12.5px] leading-[18px] text-muted-foreground">{day.complete ? '–' : 'Incompleto'}</span>
              )}
              {summary.target && <span style={{ left: `${BASE}%` }} className="absolute -inset-y-0.5 border-l-[1.5px] border-dashed border-muted-foreground" />}
            </span>
            <span className={cn('text-center text-[13.5px] tabular-nums', !day.complete && 'text-muted-foreground')}>
              {lowProtein(day) ? <span className="rounded-full bg-warning-soft px-1.5 py-0.5 font-bold text-warning-foreground">{whole(day.eaten?.protein)}</span> : whole(day.eaten?.protein)}
            </span>
            <span className="pr-2 text-right text-[13.5px] tabular-nums">{weight ? num(weight.weightKg) : '–'}</span>
          </button>
        )
      })}
      <div style={template} className="grid min-h-7 items-center border-t text-[12.5px] text-muted-foreground tabular-nums">
        <span className="pl-2.5 font-[650] text-foreground">Total</span>
        {meals.map((meal) => {
          const count = summary.meals.find((item) => item.meal === meal)?.all
          return (
            <span key={meal} className="text-center">
              {count && count.meals > 0 ? `${count.onPlan} de ${count.meals}` : '–'}
            </span>
          )
        })}
        <span className="text-center">{summary.all.extras}</span>
        <span className="pr-1 text-right">{summary.all.average ? `media ${whole(summary.all.average.kcal)}` : '–'}</span>
        <span className="text-center">{summary.all.average ? `${whole(summary.all.average.protein)} g` : '–'}</span>
        <span className="pr-2 text-right font-bold text-foreground">{lastWeight ? num(lastWeight.weightKg) : '–'}</span>
      </div>
    </div>
  )
}

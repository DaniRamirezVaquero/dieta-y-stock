import { isWeekend, kcalGap, lowProtein, missingText, STATE_LABEL, type DaysSummary, type MarkState } from '@/lib/readerView'
import { formatSigned } from '@/lib/decimal'
import { MEAL_LABEL, type MealType } from '@/lib/dietLabels'
import type { ReaderDay } from '@/lib/readerReport'
import { cn } from '@/lib/utils'
import { MARKS } from '../shared/marks'
import { dayNumber, fullDay, int, MEAL_SHORT, weekdayLetter } from './format'
import { FOCUS } from './styles'
import { Card } from './ui'

const LEGEND: readonly MarkState[] = ['plan', 'unrecorded', 'changed', 'out', 'skipped', 'extra', 'free']

function dayLabel(day: ReaderDay): string {
  const meals = day.meals.map((meal) => `${MEAL_LABEL[meal.meal]}: ${STATE_LABEL[meal.state].toLowerCase()}`)
  const extras = day.extras.length > 0 ? [`${day.extras.length} ${day.extras.length === 1 ? 'extra' : 'extras'}`] : []
  const protein = lowProtein(day) ? ['proteína bajo su mínimo'] : []
  return `${fullDay(day.date)}. ${[...meals, ...extras, ...protein].join(', ') || 'Sin plan'}. Ver qué comió`
}

function Cell({ state }: { state: MarkState }) {
  const { cell, icon: Icon, showIconInCell } = MARKS[state]
  return (
    <span aria-hidden className={cn('mx-0.5 flex h-9 items-center justify-center rounded-[9px]', cell)}>
      {showIconInCell && <Icon className="size-4" />}
    </span>
  )
}

function Totals({ day }: { day: ReaderDay }) {
  const gap = kcalGap(day)
  if (!day.complete) {
    return <span className="col-span-2 pr-1 text-right text-xs leading-tight text-muted-foreground">{missingText(day)?.replace(' por registrar', '') ?? 'Sin datos'}</span>
  }
  return (
    <>
      <span className="text-right tabular-nums">
        <span className="block text-sm leading-tight font-bold">{day.eaten ? int(day.eaten.kcal) : '–'}</span>
        {gap !== null && <span className="block text-xs leading-tight text-muted-foreground">{formatSigned(gap, 0)}</span>}
      </span>
      <span className="pr-1 text-right text-[13.5px] tabular-nums">
        {day.eaten ? <span className={cn(lowProtein(day) && 'rounded-full bg-warning-soft px-[5px] py-0.5 font-bold text-warning-foreground')}>{int(day.eaten.protein)}</span> : '–'}
      </span>
    </>
  )
}

const Head = ({ title, value, className }: { title: string; value: string; className?: string }) => (
  <span className={cn('block text-center tabular-nums', className)}>
    <span className="block text-[12.5px] leading-tight font-[650]">{title}</span>
    <span className="block text-xs leading-tight tracking-[-0.02em] text-muted-foreground">{value}</span>
  </span>
)

export function DaysMatrix({ summary, days, onDay }: { summary: DaysSummary; days: readonly ReaderDay[]; onDay: (day: string) => void }) {
  const meals: MealType[] = summary.meals.map((row) => row.meal)
  const style = { gridTemplateColumns: `36px repeat(${meals.length}, minmax(0,1fr)) 29px 44px 36px` }
  const { average, extras } = summary.all
  const minimum = summary.target?.proteinMin
  return (
    <>
      <Card className="px-2 py-1.5">
        <div className="grid h-[38px] items-center" style={style}>
          <Head title="Días" value={String(days.length)} className="pl-1.5 text-left" />
          {summary.meals.map((row) => (
            <Head key={row.meal} title={MEAL_SHORT[row.meal]} value={`${row.all.onPlan}/${row.all.meals}`} />
          ))}
          <Head title="Extra" value={String(extras)} />
          <Head title="Kcal" value={average ? int(average.kcal) : '–'} className="text-right" />
          <Head title="Prot" value={average ? int(average.protein) : '–'} className="pr-1 text-right" />
        </div>
        {days.map((day) => (
          <button key={day.date} type="button" onClick={() => onDay(day.date)} aria-label={dayLabel(day)} aria-haspopup="dialog" className={cn('grid min-h-11 w-full items-center rounded-xl text-left', isWeekend(day.date) && 'bg-secondary/60', FOCUS)} style={style}>
            <span className="pl-1.5 tabular-nums">
              <span className="block text-xs leading-tight text-muted-foreground">{weekdayLetter(day.date)}</span>
              <span className="block text-[15px] leading-[1.15] font-bold">{dayNumber(day.date)}</span>
            </span>
            {meals.map((name) => {
              const meal = day.meals.find((item) => item.meal === name)
              return meal ? <Cell key={name} state={meal.state} /> : <span key={name} />
            })}
            <span className="flex justify-center">{day.extras.length > 0 && <span className="w-[29px]"><Cell state="extra" /></span>}</span>
            <Totals day={day} />
          </button>
        ))}
      </Card>
      <ul aria-label="Leyenda" className="flex flex-wrap justify-between gap-x-3 gap-y-[5px] px-1.5 pt-1">
        {[...LEGEND, ...(days.some((day) => day.meals.some((meal) => meal.state === 'none')) ? (['none'] as const) : [])].map((state) => {
          const { cell, icon: Icon, showIconInCell } = MARKS[state]
          return (
            <li key={state} className="inline-flex items-center gap-1.5 text-[13px] leading-[1.3] whitespace-nowrap text-muted-foreground">
              <span aria-hidden className={cn('inline-flex size-5 flex-none items-center justify-center rounded-md', cell)}>
                {showIconInCell && <Icon className="size-[13px]" />}
              </span>
              {STATE_LABEL[state]}
            </li>
          )
        })}
        {minimum !== undefined && (
          <li className="inline-flex items-center gap-1.5 text-[13px] leading-[1.3] whitespace-nowrap text-muted-foreground">
            <span aria-hidden className="size-5 rounded-full bg-warning-soft" />
            Prot. &lt; {int(minimum)} g
          </li>
        )}
      </ul>
    </>
  )
}

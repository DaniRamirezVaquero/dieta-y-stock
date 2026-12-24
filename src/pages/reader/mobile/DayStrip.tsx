import { ChevronRight } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { offExtras } from '@/lib/planMargin'
import { formatSigned } from '@/lib/decimal'
import { isWeekend, kcalGap, longDate } from '@/lib/readerView'
import type { ReaderDay } from '@/lib/readerReport'
import { cn } from '@/lib/utils'
import { dayNumber, int, weekdayLetter } from './format'
import { FOCUS } from './styles'
import { Card } from './ui'

// Geometría de la columna: la línea del objetivo y cuánto mide cada kcal de más o de menos.
const BASE = 57
const PX_PER_KCAL = 0.09
const MAX_OVER = 40
const MAX_UNDER = 13
const SQUARES = 3

function offSquares(day: ReaderDay): string[] {
  const meals = day.meals.flatMap((meal) => (meal.state === 'free' ? ['bg-field-border'] : meal.state === 'changed' || meal.state === 'out' || meal.state === 'skipped' ? ['bg-warning'] : []))
  return [...meals, ...offExtras(day.extras).map(() => 'bg-warning')]
}

function Column({ day }: { day: ReaderDay }) {
  const gap = kcalGap(day)
  const squares = offSquares(day)
  const shown = squares.length > SQUARES ? squares.slice(0, SQUARES - 1) : squares
  const height = gap === null ? 0 : Math.max(3, Math.min(Math.abs(gap) * PX_PER_KCAL, gap >= 0 ? MAX_OVER : MAX_UNDER))
  const over = (gap ?? 0) >= 0
  return (
    <span className={cn('block max-w-12 min-w-[23.5px] flex-1 rounded-lg', isWeekend(day.date) && 'bg-secondary/60')}>
      <span className="flex h-[43px] flex-col items-center justify-end gap-0.5">
        {squares.length > shown.length && <span className="text-xs leading-none font-bold tabular-nums">+{squares.length - shown.length}</span>}
        {shown.map((color, index) => (
          <span key={index} className={cn('h-[13px] w-[15px] rounded', color)} />
        ))}
      </span>
      <span className="relative block h-[71px]">
        {gap !== null && <span className={cn('absolute left-1/2 -ml-1.5 w-3 bg-primary', over ? 'rounded-t' : 'rounded-b')} style={{ top: over ? BASE - height : BASE, height }} />}
        {gap !== null && gap > 200 && isWeekend(day.date) && (
          <span className="absolute -inset-x-2 text-center text-xs leading-[14px] font-bold tabular-nums" style={{ top: BASE - height - 16 }}>
            {formatSigned(gap, 0)}
          </span>
        )}
        {!day.complete && day.meals.some((meal) => meal.state === 'unrecorded') && <span className="absolute top-[50px] left-1/2 -ml-[7px] size-3.5 rounded-[5px] bg-card inset-ring-[1.5px] inset-ring-field-border" />}
      </span>
      <span className="block pb-[3px] text-center tabular-nums">
        <span className="block text-xs leading-[1.1] text-muted-foreground">{weekdayLetter(day.date)}</span>
        <span className="block text-[12.5px] leading-tight font-[650]">{dayNumber(day.date)}</span>
      </span>
    </span>
  )
}

const Key = ({ color, label }: { color: string; label: string }) => (
  <span className="inline-flex items-center gap-[5px] text-[13px] leading-[1.3] whitespace-nowrap text-muted-foreground tabular-nums">
    <span aria-hidden className={cn('size-[11px] flex-none rounded', color)} />
    {label}
  </span>
)

export function DayStrip({ days, targetKcal, onSeeDays }: { days: readonly ReaderDay[]; targetKcal: number | null; onSeeDays: () => void }) {
  const scroller = useRef<HTMLDivElement>(null)
  // Con muchos días, lo primero que se ve es lo más reciente.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth
  }, [days.length])
  const see = days.length === 1 ? 'Ver el día' : `Ver los ${days.length} días`
  return (
    <Card className="pt-0.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">Día a día</h2>
        <button type="button" onClick={onSeeDays} className={cn('flex min-h-11 items-center gap-[3px] text-sm font-[650] text-primary', FOCUS)}>
          {see}
          <ChevronRight className="size-[17px]" aria-hidden />
        </button>
      </div>
      <div ref={scroller} className="overflow-x-auto overflow-y-hidden">
        <button type="button" onClick={onSeeDays} aria-label={`Comidas fuera del plan y kcal de cada día, del ${longDate(days[0].date)} al ${longDate(days[days.length - 1].date)}. ${see}`} className={cn('relative flex w-max min-w-full text-inherit', FOCUS)}>
          {days.map((day) => (
            <Column key={day.date} day={day} />
          ))}
          {targetKcal !== null && <span aria-hidden className="absolute inset-x-0 top-[100px] border-t-[1.5px] border-dashed border-muted-foreground" />}
        </button>
      </div>
      <div className="flex flex-wrap justify-between gap-x-2 pt-1.5">
        <Key color="bg-warning" label="Fuera del plan" />
        <Key color="bg-field-border" label="Libre" />
        {targetKcal !== null && <Key color="bg-primary" label={`Kcal sobre o bajo ${int(targetKcal)}`} />}
      </div>
    </Card>
  )
}

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { offExtras } from '@/lib/planMargin'
import { formatSigned } from '@/lib/decimal'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { ReaderDay, ReaderReport } from '@/lib/readerReport'
import { daysSummary, isWeekend, kcalGap, lowProtein, type DayGroup, type PlanCount } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { MARKS } from '../shared/marks'
import { dayInitial, dayLabel, dayNumber, mealsOf, num, whole } from './format'
import { Chip, FOCUS } from './ui'
import { WeightOverlay } from './WeightOverlay'

// La matriz por días (una columna por día). `meals`: fuera del plan apilado (resumen) o una fila por comida.
export type MatrixConfig = {
  meals: 'stack' | 'rows'
  kcal: { height: number; base: number; k: number }
  protein: boolean
  mealRow: number
  extraRow: number
  // Alto de la gráfica del peso bajo las columnas; 0 = sin ella.
  weight: number
  summary: boolean
  labelWidth: number
}

const HEAD = 42
const STACK_ROW = 78
const PROTEIN_ROW = 30
// A partir de aquí las columnas se estrechan y la matriz tiene su propio scroll.
const COMPACT_FROM = 16

const Row = ({ height, children, className }: { height: number; children?: ReactNode; className?: string }) => (
  <div style={{ height }} className={cn('flex shrink-0 flex-col items-center justify-center', className)}>
    {children}
  </div>
)

function Labels({ config, meals, target }: { config: MatrixConfig; meals: ReturnType<typeof mealsOf>; target: number | null }) {
  const label = (text: string, height: number, sub?: string) => (
    <div key={text} style={{ height }} className="flex shrink-0 flex-col justify-center pr-2">
      <span className="text-sm leading-tight font-[650]">{text}</span>
      {sub && <span className="text-[13px] leading-[1.3] text-muted-foreground tabular-nums">{sub}</span>}
    </div>
  )
  return (
    <div style={{ width: config.labelWidth, paddingTop: HEAD }} className="shrink-0">
      {config.meals === 'stack' && label('Fuera del plan', STACK_ROW)}
      {label('Kcal', config.kcal.height, target === null ? undefined : `frente a ${whole(target)}`)}
      {config.protein && label('Proteína', PROTEIN_ROW)}
      {config.meals === 'rows' && meals.map((meal) => label(MEAL_LABEL[meal], config.mealRow))}
      {config.meals === 'rows' && label('Extras', config.extraRow)}
      {config.weight > 0 && label('Peso', config.weight, 'kg y tendencia')}
    </div>
  )
}

function KcalCell({ day, config, scale, compact }: { day: ReaderDay; config: MatrixConfig; scale: number; compact: boolean }) {
  const { height, base } = config.kcal
  const gap = kcalGap(day)
  if (gap === null) {
    return (
      <span style={{ height }} className="relative block shrink-0">
        {!day.complete && <span aria-hidden style={{ top: base - 11 }} className="absolute left-1/2 size-[22px] -translate-x-1/2 rounded-check inset-ring-[1.5px] inset-ring-field-border bg-card" />}
      </span>
    )
  }
  const size = Math.max(3, Math.abs(gap) * scale)
  return (
    <span style={{ height }} className="relative block shrink-0">
      <span
        aria-hidden
        style={{ top: gap >= 0 ? base - size : base, height: size }}
        className={cn('absolute left-1/2 w-[18px] max-w-[70%] -translate-x-1/2 bg-primary', gap >= 0 ? 'rounded-t' : 'rounded-b')}
      />
      <span style={{ top: gap >= 0 ? base - size - 17 : base + size + 3 }} className={cn('absolute inset-x-0 text-center leading-[14px] font-[650] tabular-nums', compact ? 'text-[11px]' : 'text-xs')}>
        {formatSigned(gap, 0)}
      </span>
    </span>
  )
}

function Stack({ day }: { day: ReaderDay }) {
  const off = [
    ...day.meals.filter((meal) => meal.state === 'changed' || meal.state === 'out' || meal.state === 'skipped' || meal.state === 'free').map((meal) => meal.state),
    ...offExtras(day.extras).map(() => 'extra' as const),
  ]
  const shown = off.length > 3 ? off.slice(0, 2) : off
  return (
    <Row height={STACK_ROW} className="justify-end gap-[3px]">
      {shown.map((state, index) => (
        <Chip key={index} state={state} size="size-[23px]" />
      ))}
      {off.length > 3 && <span className="text-xs font-bold text-warning-foreground">+{off.length - 2}</span>}
    </Row>
  )
}

function Cell({ day, meal, height }: { day: ReaderDay; meal: ReaderDay['meals'][number]['meal']; height: number }) {
  const state = day.meals.find((item) => item.meal === meal)?.state ?? 'none'
  const mark = MARKS[state]
  const Icon = mark.icon
  return (
    <Row height={height}>
      <span aria-hidden data-state={state} style={{ height: height - 6 }} className={cn('flex w-[86%] max-w-[50px] items-center justify-center rounded-[9px]', mark.cell, state === 'free' && 'bg-card')}>
        {mark.showIconInCell && <Icon className="size-[17px]" />}
      </span>
    </Row>
  )
}

function Summary({ report, config, meals }: { report: ReaderReport; config: MatrixConfig; meals: ReturnType<typeof mealsOf> }) {
  const summary = daysSummary(report)
  const pair = (height: number, key: string, left: string, right: string) => (
    <div key={key} style={{ height }} className="flex shrink-0 items-center text-sm tabular-nums">
      <span className="w-1/2 text-right font-semibold whitespace-nowrap">{left}</span>
      <span className="w-1/2 text-right font-bold whitespace-nowrap">{right}</span>
    </div>
  )
  const both = (get: (group: DayGroup) => string) => [get(summary.weekdays), get(summary.weekend)] as const
  const count = ({ onPlan, meals: total }: PlanCount) => (total === 0 ? '–' : `${onPlan}/${total}`)
  return (
    <div className="w-[108px] shrink-0" role="group" aria-label="Medias de lunes a viernes y de fin de semana">
      <div style={{ height: HEAD }} className="flex items-center text-[13px] text-muted-foreground">
        <span className="w-1/2 text-right">L a V</span>
        <span className="w-1/2 text-right">S y D</span>
      </div>
      {pair(config.kcal.height, 'kcal', ...both((group) => whole(group.average?.kcal)))}
      {config.protein && pair(PROTEIN_ROW, 'protein', ...both((group) => whole(group.average?.protein)))}
      {meals.map((meal) => {
        const row = summary.meals.find((item) => item.meal === meal)
        return pair(config.mealRow, meal, row ? count(row.weekdays) : '–', row ? count(row.weekend) : '–')
      })}
      {pair(config.extraRow, 'extra', ...both((group) => num(group.extras, 0)))}
    </div>
  )
}

type Props = {
  report: ReaderReport
  config: MatrixConfig
  selected: string | null
  // Con la columna elegida marcada (aria-pressed); en el resumen, tocar un día lleva a otro apartado.
  onPick: (date: string) => void
}

export function DayMatrix({ report, config, selected, onPick }: Props) {
  const { days } = report
  const meals = mealsOf(days)
  const compact = days.length > COMPACT_FROM
  const minColumn = compact ? 44 : 36
  const scroller = useRef<HTMLDivElement>(null)
  // Con scroll propio se empieza por lo más reciente.
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth
  }, [days.length])

  const gaps = days.flatMap((day) => kcalGap(day) ?? [])
  const above = Math.max(1, ...gaps)
  const below = Math.max(1, ...gaps.map((gap) => -gap))
  const { base, height, k } = config.kcal
  const scale = Math.min(k, (base - 18) / above, (height - base - 18) / below)
  const target = daysSummary(report).target?.kcal ?? null

  const withToday = config.weight > 0 && !report.period?.ended && report.measurements.some((item) => item.day === report.today) && !days.some((day) => day.date === report.today)
  const columns = days.length + (withToday ? 1 : 0)
  const kcalTop = HEAD + (config.meals === 'stack' ? STACK_ROW : 0)

  return (
    <div className="flex min-w-0">
      <Labels config={config} meals={meals} target={target} />
      <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto">
        <div className="relative" style={{ minWidth: columns * minColumn, maxWidth: columns * 90 }}>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {days.map((day) => {
              const on = day.date === selected
              return (
                <button
                  key={day.date}
                  type="button"
                  aria-label={`${dayLabel(day)}. Ver qué comió`}
                  aria-pressed={selected === null ? undefined : on}
                  onClick={() => onPick(day.date)}
                  className={cn('flex flex-col rounded-inner', FOCUS, 'focus-visible:-outline-offset-2', isWeekend(day.date) && 'bg-secondary/60', on && 'inset-ring-2 inset-ring-primary')}
                >
                  <Row height={HEAD} className="gap-px">
                    <span className="text-xs leading-none text-muted-foreground">{dayInitial(day.date)}</span>
                    <span className={cn('min-w-6 rounded-full px-1 py-0.5 text-center text-sm leading-tight font-bold tabular-nums', on && 'bg-primary text-primary-foreground')}>{dayNumber(day.date)}</span>
                  </Row>
                  {config.meals === 'stack' && <Stack day={day} />}
                  <KcalCell day={day} config={config} scale={scale} compact={compact} />
                  {config.protein && (
                    <Row height={PROTEIN_ROW} className={cn('tabular-nums', compact ? 'text-xs' : 'text-[13.5px]', !day.complete && 'text-muted-foreground')}>
                      {lowProtein(day) ? <span className="rounded-full bg-warning-soft px-1.5 py-0.5 font-bold text-warning-foreground">{whole(day.eaten?.protein)}</span> : <span>{whole(day.eaten?.protein)}</span>}
                    </Row>
                  )}
                  {config.meals === 'rows' && meals.map((meal) => <Cell key={meal} day={day} meal={meal} height={config.mealRow} />)}
                  {config.meals === 'rows' && (
                    <Row height={config.extraRow}>{day.extras.length > 0 && <Chip state="extra" size="h-7 w-[86%] max-w-[50px]" />}</Row>
                  )}
                  {config.weight > 0 && <span style={{ height: config.weight }} className="block shrink-0" />}
                </button>
              )
            })}
            {withToday && (
              <div className="flex flex-col">
                <Row height={HEAD} className="gap-px">
                  <span className="text-xs leading-none text-muted-foreground">Hoy</span>
                  <span className="text-sm leading-tight font-bold tabular-nums">{dayNumber(report.today)}</span>
                </Row>
              </div>
            )}
          </div>
          {target !== null && <div aria-hidden style={{ top: kcalTop + base }} className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-muted-foreground" />}
          {config.weight > 0 && <WeightOverlay report={report} dates={[...days.map((day) => day.date), ...(withToday ? [report.today] : [])]} height={config.weight} />}
        </div>
      </div>
      {config.summary && <Summary report={report} config={config} meals={meals} />}
    </div>
  )
}

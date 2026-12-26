import { TriangleAlert } from 'lucide-react'
import { WEEKDAY_LABEL } from '@/lib/dietLabels'
import type { ReaderReport } from '@/lib/readerReport'
import { targetLine, dietDates, dietHeadline, dietView, STATE_LABEL, type DietCell, type DietView, type MealCard } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { ExcludedList } from '../shared/ExcludedList'
import { MARKS } from '../shared/marks'
import type { ReaderLayout } from '../useReaderLayout'
import { Header } from './Header'
import type { ScreenProps } from './types'
import { Card, CardTitle, Empty, FOCUS, Muted } from './ui'

const times = (count: number) => `${count} ${count === 1 ? 'vez' : 'veces'}`
const joined = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}` : (items[0] ?? ''))

function Meal({ card }: { card: MealCard }) {
  const warnings = [
    ...(card.instead.length > 0 ? [`En su lugar: ${joined(card.instead)}.`] : []),
    ...(card.skipped > 0 ? [`Se la saltó ${times(card.skipped)}.`] : []),
  ].join(' ')
  return (
    <Card className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 pb-1">
        <h2 className="text-body font-bold">{card.label}</h2>
        <span className="text-[13px] text-muted-foreground tabular-nums">
          <b className="text-body text-foreground">{card.count.onPlan}</b> de {card.count.meals}
        </span>
      </div>
      {card.options.map((option) => (
        <p key={option.name} className="flex min-h-[22px] items-center justify-between gap-2">
          <span className="line-clamp-2 text-sm leading-tight font-semibold [overflow-wrap:anywhere]" title={option.name}>
            {option.name}
          </span>
          <span className="text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">{times(option.times)}</span>
        </p>
      ))}
      {warnings ? (
        <p className="mt-1 flex gap-2 rounded-[10px] bg-warning-soft px-2.5 py-1.5 text-[13px] leading-snug text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-[15px] shrink-0" aria-hidden />
          <span className="line-clamp-4" title={warnings}>
            {warnings}
          </span>
        </p>
      ) : (
        <Muted>{card.count.meals > 0 ? 'Ningún día se ha salido' : 'Sin comidas apuntadas'}</Muted>
      )}
    </Card>
  )
}

const isOff = (state: DietCell['state']) => state === 'changed' || state === 'out' || state === 'skipped' || state === 'unrecorded'

function Cell({ cell, meal, onPick, dense }: { cell: DietCell; meal: string; onPick: (date: string) => void; dense: boolean }) {
  const planned = cell.planned ?? (cell.free ? 'Comida libre' : '–')
  const off = cell.state && isOff(cell.state) ? cell.state : null
  const Icon = off ? MARKS[off].icon : null
  const note = off ? (cell.eaten ?? STATE_LABEL[off]) : null
  const className = cn(
    'flex h-full w-full min-w-0 flex-col justify-center gap-0.5 rounded-xl px-2 py-1.5 text-left',
    dense ? 'min-h-[48px]' : 'min-h-[86px]',
    off === 'unrecorded' ? 'inset-ring-[1.5px] inset-ring-field-border' : off ? 'bg-warning-soft' : cell.free ? 'bg-secondary' : '',
  )
  const content = (
    <>
      <span className="line-clamp-3 text-[13.5px] leading-tight font-semibold text-pretty [overflow-wrap:anywhere]" title={planned}>
        {planned}
      </span>
      {cell.note && (
        <span className="line-clamp-2 text-[12.5px] leading-tight text-muted-foreground [overflow-wrap:anywhere]" title={cell.note}>
          {cell.note}
        </span>
      )}
      {cell.isToday && <span className="text-[12.5px] leading-tight font-[650] text-primary">Toca hoy</span>}
      {Icon && (
        <span className={cn('flex gap-1 text-[12.5px] leading-tight', off === 'unrecorded' ? 'text-muted-foreground' : 'text-warning-foreground')} title={note ?? undefined}>
          <Icon className="mt-px size-[13px] shrink-0" aria-hidden />
          <span className="line-clamp-2 [overflow-wrap:anywhere]">{note}</span>
        </span>
      )}
    </>
  )
  const date = cell.date
  if (!date) return <div className={className}>{content}</div>
  return (
    <button type="button" className={cn(className, FOCUS)} onClick={() => onPick(date)} aria-label={`${meal} del ${WEEKDAY_LABEL[cell.weekday].toLowerCase()}: ${planned}${cell.note ? `. ${cell.note}` : ''}${note ? `. ${STATE_LABEL[off!]}: ${note}` : ''}. Ver ese día`}>
      {content}
    </button>
  )
}

// Apaisado y escritorio: los días en columnas. Vertical: los días en filas.
function Weeks({ view, portrait, onPick }: { view: DietView; portrait: boolean; onPick: (date: string) => void }) {
  const title = view.weeks[0].rows.map((row) => row.label)
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <CardTitle>{joined(title.map((label, index) => (index === 0 ? label : label.toLowerCase())))}</CardTitle>
        <Muted>En calabaza, lo que no fue según la dieta. Toca un plato para ver ese día</Muted>
      </div>
      {view.weeks.map((week) => (
        <div key={week.week} role="group" aria-label={`Semana ${week.week}`} className="border-t pt-1">
          {portrait ? (
            <div className="grid items-stretch gap-1" style={{ gridTemplateColumns: `96px repeat(${week.rows.length}, minmax(0, 1fr))` }}>
              <h3 className="text-sm font-bold">Semana {week.week}</h3>
              {week.rows.map((row) => (
                <span key={row.meal} className="pl-2 text-[13px] text-muted-foreground">
                  {row.label}
                </span>
              ))}
              {week.rows[0].cells.map((_, day) => [
                <span key={`day-${day}`} className="self-center text-sm font-[650]">
                  {WEEKDAY_LABEL[week.rows[0].cells[day].weekday]}
                </span>,
                ...week.rows.map((row) => <Cell key={`${row.meal}-${day}`} cell={row.cells[day]} meal={row.label} onPick={onPick} dense />),
              ])}
            </div>
          ) : (
            <div className="grid grid-cols-[86px_repeat(7,minmax(0,1fr))] items-stretch gap-1">
              <h3 className="text-[13px] font-bold">Semana {week.week}</h3>
              {week.rows[0].cells.map((cell) => (
                <span key={cell.weekday} className="truncate pl-2 text-[13px] font-[650] text-muted-foreground">
                  {WEEKDAY_LABEL[cell.weekday]}
                </span>
              ))}
              {week.rows.map((row) => [
                <span key={row.meal} className="self-center text-[13px] text-muted-foreground">
                  {row.label}
                </span>,
                ...row.cells.map((cell) => <Cell key={`${row.meal}-${cell.weekday}`} cell={cell} meal={row.label} onPick={onPick} dense={false} />),
              ])}
            </div>
          )}
        </div>
      ))}
    </Card>
  )
}

function Excluded({ report }: { report: ReaderReport }) {
  if (!report.exclusions?.length) return null
  return (
    <Card className="flex flex-col gap-1">
      <ExcludedList report={report} />
    </Card>
  )
}

function subtitle(report: ReaderReport): string | null {
  const { menu, today } = report
  if (!menu) return null
  const diet = report.diets.find((item) => item.id === menu.dietId)
  const since = diet ? `${diet.name}, ${dietDates(diet, today)}. ` : ''
  return menu.weeks > 1 && menu.currentWeek !== null ? `${since}Hoy va por la semana ${menu.currentWeek} de ${menu.weeks}` : since.trim().replace(/\.$/, '') || null
}

export function DietScreen({ report, go, scope, layout }: ScreenProps & { layout: Exclude<ReaderLayout, 'mobile'> }) {
  const view = dietView(report)
  const portrait = layout === 'portrait'
  if (!view) {
    return (
      <>
        <Header report={report} lines={['Dieta']} scope={scope} />
        <Empty title="Aún no ha importado ninguna dieta" text={`Cuando ${report.person.name} importe la que le has pautado, verás aquí su menú.`} />
      </>
    )
  }
  return (
    <>
      <Header report={report} lines={[dietHeadline(report)]} sub={subtitle(report)} scope={scope} compact={portrait} />
      {targetLine(report.target) && <p className="text-body font-[650] tabular-nums">{targetLine(report.target)}</p>}
      <Excluded report={report} />
      {view.cards.length > 0 && (
        <div className="grid grid-cols-3 gap-3.5">
          {view.cards.map((card) => (
            <Meal key={card.meal} card={card} />
          ))}
        </div>
      )}
      {view.weeks.length > 0 && <Weeks view={view} portrait={portrait} onPick={(date) => go('dias', date)} />}
    </>
  )
}

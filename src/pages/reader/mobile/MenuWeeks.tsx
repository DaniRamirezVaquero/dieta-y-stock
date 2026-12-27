import { useState } from 'react'
import { Segmented } from '@/components/Segmented'
import { STATE_LABEL, type DietCell, type DietView } from '@/lib/readerView'
import { WEEKDAY_SHORT } from '@/lib/dietLabels'
import { cn } from '@/lib/utils'
import { MARKS } from '../shared/marks'
import { fullDay } from './format'
import { FOCUS } from './styles'
import { Card } from './ui'

type Week = DietView['weeks'][number]

const UNUSUAL = new Set(['changed', 'out', 'skipped', 'unrecorded'])

function Slot({ cell, label, showLabel, onDay }: { cell: DietCell; label: string; showLabel: boolean; onDay: (day: string) => void }) {
  const unusual = cell.state !== null && UNUSUAL.has(cell.state)
  const Icon = cell.state ? MARKS[cell.state].icon : null
  const planned = cell.free ? 'Libre' : (cell.planned ?? '–')
  const what = unusual && cell.state ? `${STATE_LABEL[cell.state]}${cell.eaten ? `: ${cell.eaten}` : ''}` : null
  const content = (
    <>
      {showLabel && <span className="text-xs leading-tight text-muted-foreground">{label}</span>}
      <span className="line-clamp-3 text-[13px] leading-[1.22] font-semibold [overflow-wrap:anywhere]">{planned}</span>
      {cell.note && <span className="line-clamp-2 text-xs leading-tight text-muted-foreground [overflow-wrap:anywhere]">{cell.note}</span>}
      {what && Icon && (
        <span className={cn('flex gap-1 text-xs leading-tight', cell.state === 'unrecorded' ? 'text-muted-foreground' : 'text-warning-foreground')}>
          <Icon className="mt-px size-3 flex-none" aria-hidden />
          <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{cell.eaten ?? (cell.state && STATE_LABEL[cell.state])}</span>
        </span>
      )}
    </>
  )
  const className = cn(
    'flex min-h-11 w-full min-w-0 flex-col justify-center gap-0.5 rounded-[10px] px-[7px] py-1 text-left',
    cell.state === 'unrecorded' ? 'inset-ring-[1.5px] inset-ring-field-border' : unusual ? 'bg-warning-soft' : cell.free && 'bg-secondary',
  )
  if (!cell.date) return <div className={className}>{content}</div>
  const date = cell.date
  return (
    <button type="button" className={cn(className, FOCUS)} onClick={() => onDay(date)} aria-haspopup="dialog" aria-label={`${label}, ${fullDay(date)}: ${planned}${cell.note ? `. ${cell.note}` : ''}${what ? `. ${what}` : ''}. Ver ese día`}>
      {content}
    </button>
  )
}

export function MenuWeeks({ weeks, onDay }: { weeks: Week[]; onDay: (day: string) => void }) {
  const [chosen, setChosen] = useState<string | null>(null)
  const week = weeks.find((item) => String(item.week) === chosen) ?? weeks.find((item) => item.isCurrent) ?? weeks[0]
  // Con una o dos comidas van en columnas con su título; con más, cada casilla dice cuál es.
  const columns = Math.min(2, week.rows.length)
  const labelled = week.rows.length > 2
  const style = { gridTemplateColumns: `32px repeat(${columns}, minmax(0,1fr))` }
  return (
    <Card className="px-2.5 pt-2.5 pb-2">
      {weeks.length > 1 && (
        <Segmented
          label="Semana del menú"
          value={String(week.week)}
          onChange={setChosen}
          options={weeks.map((item) => ({ value: String(item.week), label: weeks.length > 2 ? `Sem. ${item.week}${item.isCurrent ? ' (hoy)' : ''}` : `Semana ${item.week}${item.isCurrent ? ', la de hoy' : ''}` }))}
        />
      )}
      {!labelled && (
        <div aria-hidden className="grid gap-x-1 pt-[7px] pb-1 text-xs font-[650] text-muted-foreground" style={style}>
          <span />
          {week.rows.map((row) => (
            <span key={row.meal} className="pl-[7px]">
              {row.label}
            </span>
          ))}
        </div>
      )}
      <ul className={cn(labelled && 'pt-2')}>
        {week.rows[0].cells.map((first, day) => (
          <li key={first.weekday} className="grid gap-x-1 gap-y-0.5 border-t border-border py-0.5" style={style}>
            <div className="flex flex-col justify-center pl-0.5" style={{ gridRow: `span ${Math.ceil(week.rows.length / columns)}` }}>
              <span className="text-[13px] leading-tight font-[650]">{WEEKDAY_SHORT[first.weekday]}</span>
              {first.isToday && <span className="text-xs leading-tight font-bold text-primary">Hoy</span>}
            </div>
            {week.rows.map((row) => (
              <Slot key={row.meal} cell={row.cells[day]} label={row.label} showLabel={labelled} onDay={onDay} />
            ))}
          </li>
        ))}
      </ul>
    </Card>
  )
}

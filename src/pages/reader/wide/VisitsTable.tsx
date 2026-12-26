import { addDays, formatDayRecent } from '@/lib/dates'
import { changeOf, metricValue, totalChange, type BodyMetricId, type DietBlock, type Evolution } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { num } from './format'
import { FOCUS } from './ui'

type TableProps = { evo: Evolution; metric: BodyMetricId; onMetric: (id: BodyMetricId) => void; span: DietBlock | null; today: string }

export function VisitsTable({ evo, metric, onMetric, span, today }: TableProps) {
  const total = totalChange(evo)
  const inSpan = (day: string) => span !== null && day >= addDays(span.from, -2) && day <= addDays(span.to, 2)
  const kind = evo.columnKind === 'visits' ? 'visita' : 'medida'
  return (
    <table className="w-full table-fixed border-collapse tabular-nums">
      <caption className="sr-only">Medidas en cada {kind}</caption>
      <colgroup>
        <col className="w-[92px]" />
        {evo.columns.map((column) => (
          <col key={column.day} />
        ))}
        <col className="w-16" />
      </colgroup>
      <thead>
        <tr className="h-[26px] text-[13px] text-muted-foreground">
          <td />
          {evo.columns.map((column) => (
            <th key={column.day} scope="col" className={cn('font-[650]', inSpan(column.day) && 'bg-primary/10')}>
              {formatDayRecent(column.day, today)}
            </th>
          ))}
          <th scope="col" className="pr-2 text-right font-[650]">
            {evo.first && evo.first.day !== evo.columns[0]?.day ? `Desde ${formatDayRecent(evo.first.day, today)}` : 'Cambio'}
          </th>
        </tr>
      </thead>
      <tbody>
        {evo.metrics.map((item) => {
          const on = item.id === metric
          const change = total ? changeOf(total.changes, item.id) : null
          return (
            <tr key={item.id} className={cn('h-11', on && 'bg-secondary')}>
              <th scope="row" className="rounded-l-xl p-0 text-left">
                <button type="button" aria-pressed={on} onClick={() => onMetric(item.id)} className={cn('flex min-h-11 w-full items-center gap-1.5 pl-2 text-sm font-[650] whitespace-nowrap', FOCUS, '-outline-offset-2')}>
                  <span aria-hidden className={cn('size-2 shrink-0 rounded-full', on && 'bg-primary')} />
                  {item.label}
                  <span className="sr-only"> en {item.unit}</span>
                </button>
              </th>
              {evo.columns.map((column, index) => (
                <td key={column.day} className={cn('text-center text-body', index === 0 || index === evo.columns.length - 1 ? 'font-bold' : 'font-medium', inSpan(column.day) && 'bg-primary/10')}>
                  {num(metricValue(column, item.id))}
                </td>
              ))}
              <td className="rounded-r-xl pr-2 text-right text-body font-bold whitespace-nowrap">{change?.text ?? '–'}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

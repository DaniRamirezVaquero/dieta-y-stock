import { formatDayRecent } from '@/lib/dates'
import { changeOf, metricValue, totalChange, type BodyMetricId, type DietBlock, type Evolution } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { one } from './format'
import { FOCUS } from './styles'
import { Card } from './ui'

type Props = { evo: Evolution; mark: string; metricId: BodyMetricId; span: DietBlock | null; onMetric: (id: BodyMetricId) => void }

export function EvolutionTable({ evo, mark, metricId, span, onMetric }: Props) {
  const total = totalChange(evo)
  return (
    <Card className="overflow-x-auto px-2.5 pt-1.5 pb-2">
      <table className="w-full table-fixed border-collapse text-center tabular-nums">
        <caption className="sr-only">Medidas de cada {mark.toLowerCase()} y cambio total</caption>
        <thead>
          <tr>
            <th scope="col" className="w-11">
              <span className="sr-only">{mark}</span>
            </th>
            {evo.metrics.map((metric) => (
              <th key={metric.id} scope="col" className="p-0 font-normal">
                <button type="button" onClick={() => onMetric(metric.id)} aria-pressed={metric.id === metricId} className={cn('flex min-h-11 w-full flex-col items-center justify-center rounded-t-[10px]', metric.id === metricId && 'bg-secondary', FOCUS)}>
                  <span className="text-xs leading-tight font-[650] whitespace-nowrap">{metric.label}</span>
                  <span className="text-xs leading-tight text-muted-foreground">{metric.unit}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {evo.columns.map((item) => {
            const inSpan = span !== null && item.day >= span.from && item.day <= span.to
            return (
              <tr key={`${item.day}-${item.source}`} className={cn('h-7 border-t border-border', inSpan && 'bg-primary/10')}>
                <th scope="row" className="pl-0.5 text-left text-[12.5px] font-[650] whitespace-nowrap text-muted-foreground">
                  {formatDayRecent(item.day, evo.to)}
                </th>
                {evo.metrics.map((metric) => {
                  const value = metricValue(item, metric.id)
                  return (
                    <td key={metric.id} className={cn('text-sm', metric.id === metricId && 'bg-secondary')}>
                      {value === null ? '–' : one(value)}
                    </td>
                  )
                })}
              </tr>
            )
          })}
          {total && (
            <tr className="h-7 border-t-[1.5px] border-field-border">
              <th scope="row" className="pl-0.5 text-left text-xs font-[650] tracking-[-0.03em]">
                Cambio
              </th>
              {evo.metrics.map((metric) => (
                <td key={metric.id} className={cn('text-[13px] font-[750] whitespace-nowrap', metric.id === metricId && 'bg-secondary')}>
                  {changeOf(total.changes, metric.id)?.text ?? '–'}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </Card>
  )
}

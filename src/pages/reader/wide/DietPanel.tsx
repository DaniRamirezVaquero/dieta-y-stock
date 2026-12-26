import { Button } from '@/components/ui/button'
import { daysBetween, formatDayRecent } from '@/lib/dates'
import type { ReaderReport } from '@/lib/readerReport'
import { changeOf, spanChange, totalChange, type BodyMetricId, type DietBlock, type Evolution, type MetricChange, type SpanChange } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { kg, pct } from './evolutionFormat'
import { CardTitle, Muted } from './ui'

const changeText = (changes: MetricChange[], id: BodyMetricId): string => {
  const change = changeOf(changes, id)
  return change ? `${change.text} ${change.metric.changeUnit}` : '–'
}

function Bar({ label, change, max, tone }: { label: string; change: MetricChange | null; max: number; tone: string }) {
  return (
    <div>
      <p className="flex items-baseline justify-between">
        <span className="text-sm font-[650]">{label}</span>
        <span className="text-body font-bold tabular-nums">{change ? `${change.text} kg` : '–'}</span>
      </p>
      <div aria-hidden className="mt-1 h-3.5">
        {change && change.delta !== 0 && <div style={{ width: `${Math.min(100, (Math.abs(change.delta) / max) * 100)}%` }} className={cn('h-3.5 min-w-[3px] rounded-r-md rounded-l-sm', tone)} />}
      </div>
    </div>
  )
}

function planRange(blocks: DietBlock[]): string {
  const values = blocks.flatMap((block) => (block.pct === null ? [] : [block.pct]))
  if (values.length === 0) return '–'
  const low = Math.min(...values)
  const high = Math.max(...values)
  return low === high ? `${low} %` : `entre ${low} y ${high} %`
}

// Lo que cambió en la dieta elegida o, sin elegir, en todo el periodo.
export function DietPanel({ report, evo, block, onClear }: { report: ReaderReport; evo: Evolution; block: DietBlock | null; onClear: () => void }) {
  const change: SpanChange | null = block ? spanChange(report, block.from, block.to) : totalChange(evo)
  const changes = change?.changes ?? []
  const weight = changeOf(changes, 'weight')
  const fat = changeOf(changes, 'fatKg')
  const muscle = changeOf(changes, 'muscle')
  const max = Math.max(0.1, ...[weight, fat, muscle].map((item) => Math.abs(item?.delta ?? 0)))
  const weeks = change ? Math.round(daysBetween(change.from, change.to) / 7) : 0
  const title = block ? block.diet.name : weeks > 0 ? `${weeks === 1 ? 'La última semana' : `Las ${weeks} semanas`}` : 'Todo el periodo'
  const range = block ? `${formatDayRecent(block.from, report.today)} a ${formatDayRecent(block.to, report.today)}` : change ? `${formatDayRecent(change.from, report.today)} a ${formatDayRecent(change.to, report.today)}, ${evo.blocks.length} ${evo.blocks.length === 1 ? 'dieta' : 'dietas'}` : null
  const rows: Array<[string, string]> = [
    ['% graso', changeText(changes, 'fatPct')],
    ['Cintura', changeText(changes, 'waist')],
    ['Cadera', changeText(changes, 'hip')],
    ['Según el plan', block ? pct(block.pct) : planRange(evo.blocks)],
  ]
  return (
    <div className="flex flex-col gap-2.5">
      <div>
        <CardTitle>{title}</CardTitle>
        {range && <Muted className="mt-0.5">{range}</Muted>}
      </div>
      {weight ? (
        <p className="text-[38px] leading-[1.12] font-extrabold tracking-[-0.03em] tabular-nums">
          {weight.text}
          <span className="text-[17px] font-semibold tracking-normal text-muted-foreground"> kg entre {evo.columnKind === 'visits' ? 'visitas' : 'medidas'}{change && block ? ` (${formatDayRecent(change.from, report.today)} a ${formatDayRecent(change.to, report.today)})` : ''}</span>
        </p>
      ) : (
        <p className="text-body text-muted-foreground">No hay dos medidas para comparar en estas fechas.</p>
      )}
      {block && block.deltaKg !== null && <p className="text-sm text-muted-foreground tabular-nums">Tendencia del peso en la dieta: {kg(block.deltaKg)}</p>}
      <Bar label="Grasa" change={fat} max={max} tone="bg-primary" />
      <Bar label="Músculo" change={muscle} max={max} tone="bg-muted-foreground" />
      <ul className="divide-y border-t">
        {rows.map(([label, value]) => (
          <li key={label} className="flex min-h-9 items-center justify-between gap-2">
            <span className="text-sm font-[650]">{label}</span>
            <span className="text-right text-sm font-[650] tabular-nums">{value}</span>
          </li>
        ))}
      </ul>
      {block && (
        <Button type="button" variant="outline" onClick={onClear}>
          Ver todo el periodo
        </Button>
      )}
    </div>
  )
}

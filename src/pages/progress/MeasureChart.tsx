import { makeScale } from '@/lib/chartScale'
import { formatDayRecent } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { seriesSegments, type MetricDef, type SeriesPoint } from '@/lib/measureStats'
import { ChartFrame } from './ChartFrame'

type MeasureChartProps = {
  metric: MetricDef
  points: SeriesPoint[]
  // Bíceps y cuádriceps: el lado izquierdo, en la misma gráfica con trazo discontinuo y marcador hueco.
  second?: SeriesPoint[]
  // Días con revisión de su fuente: si uno cae entre dos puntos sin la medida, la línea se corta (hueco, no interpolación).
  revisions: string[]
  today: string
  name: string
  person: 1 | 2
}

const UNIT_ARIA = { kg: 'kg', '%': '%', nivel: '', cm: 'cm' } as const

// Una medida en el tiempo: puntos y línea de su fuente; los huecos sin medida se dejan como huecos.
export function MeasureChart({ metric, points, second = [], revisions, today, name, person }: MeasureChartProps) {
  const every = [...points, ...second].sort((a, b) => a.day.localeCompare(b.day))
  const first = every[0]
  const last = every.at(-1)
  if (!first || !last) return <p className="text-body text-muted-foreground">No hay medidas en este periodo.</p>
  const segments = seriesSegments(points, revisions)
  const scale = makeScale(first.day, last.day, every.map((point) => point.value))
  const color = person === 1 ? 'stroke-person-1' : 'stroke-person-2'
  const unit = UNIT_ARIA[metric.unit]
  const count = (total: number) => `${total} ${total === 1 ? 'medida' : 'medidas'}`
  return (
    <>
    {unit && <p className="text-label font-normal text-muted-foreground">En {unit}</p>}
    <ChartFrame
      scale={scale}
      start={first.day}
      end={last.day}
      today={today}
      digits={metric.digits}
      ariaLabel={
        second.length > 0
          ? `${metric.title} de ${name}, derecho e izquierdo: ${count(points.length)} del derecho y ${second.length} del izquierdo`
          : `${metric.title} de ${name}: ${count(points.length)}, ${points.length === 1 ? '' : `de ${formatDecimal(first.value, metric.digits)} a `}${formatDecimal(last.value, metric.digits)}${unit ? ` ${unit}` : ''}`
      }
    >
      {segments.map((segment) =>
        segment.length > 1 ? (
          <polyline
            key={segment[0].id}
            points={segment.map((point) => `${scale.x(point.day).toFixed(1)},${scale.y(point.value).toFixed(1)}`).join(' ')}
            pathLength={1}
            fill="none"
            className={`chart-line ${color}`}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null,
      )}
      {points.map((point) => (
        <circle key={point.id} cx={scale.x(point.day)} cy={scale.y(point.value)} r={4} className={person === 1 ? 'chart-points fill-person-1 stroke-card' : 'chart-points fill-person-2 stroke-card'} strokeWidth={2}>
          <title>{`${formatDayRecent(point.day, today)}${second.length > 0 ? ', derecho' : ''}: ${formatDecimal(point.value, metric.digits)}${unit ? ` ${unit}` : ''}`}</title>
        </circle>
      ))}
      {seriesSegments(second, revisions).map((segment) =>
        segment.length > 1 ? (
          <polyline
            key={`i-${segment[0].id}`}
            points={segment.map((point) => `${scale.x(point.day).toFixed(1)},${scale.y(point.value).toFixed(1)}`).join(' ')}
            fill="none"
            className={color}
            strokeWidth={2.5}
            strokeDasharray="6 4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null,
      )}
      {second.map((point) => (
        <circle key={`i-${point.id}`} cx={scale.x(point.day)} cy={scale.y(point.value)} r={4} className={person === 1 ? 'fill-card stroke-person-1' : 'fill-card stroke-person-2'} strokeWidth={2.5}>
          <title>{`${formatDayRecent(point.day, today)}, izquierdo: ${formatDecimal(point.value, metric.digits)}${unit ? ` ${unit}` : ''}`}</title>
        </circle>
      ))}
    </ChartFrame>
    </>
  )
}

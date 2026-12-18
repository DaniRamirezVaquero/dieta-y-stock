import { makeScale } from '@/lib/chartScale'
import { formatDayRecent } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { seriesSegments, type MetricDef, type SeriesPoint } from '@/lib/measureStats'
import { ChartFrame } from './ChartFrame'

type MeasureChartProps = {
  metric: MetricDef
  points: SeriesPoint[]
  // Días con revisión de su fuente: si uno cae entre dos puntos sin la medida, la línea se corta (hueco, no interpolación).
  revisions: string[]
  today: string
  name: string
  person: 1 | 2
}

const UNIT_ARIA = { kg: 'kg', '%': '%', nivel: '', cm: 'cm' } as const

// Una medida en el tiempo: puntos y línea de su fuente; los huecos sin medida se dejan como huecos.
export function MeasureChart({ metric, points, revisions, today, name, person }: MeasureChartProps) {
  const first = points[0]
  const last = points.at(-1)
  if (!first || !last) return <p className="text-body text-muted-foreground">No hay medidas en este periodo.</p>
  const segments = seriesSegments(points, revisions)
  const scale = makeScale(first.day, last.day, points.map((point) => point.value))
  const color = person === 1 ? 'stroke-person-1' : 'stroke-person-2'
  const unit = UNIT_ARIA[metric.unit]
  return (
    <ChartFrame
      scale={scale}
      start={first.day}
      end={last.day}
      today={today}
      digits={metric.digits}
      ariaLabel={`${metric.title} de ${name}: ${points.length} medidas, de ${formatDecimal(first.value, metric.digits)} a ${formatDecimal(last.value, metric.digits)}${unit ? ` ${unit}` : ''}`}
    >
      {segments.map((segment) =>
        segment.length > 1 ? (
          <polyline
            key={segment[0].id}
            points={segment.map((point) => `${scale.x(point.day).toFixed(1)},${scale.y(point.value).toFixed(1)}`).join(' ')}
            fill="none"
            className={color}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null,
      )}
      {points.map((point) => (
        <circle key={point.id} cx={scale.x(point.day)} cy={scale.y(point.value)} r={4} className={person === 1 ? 'fill-person-1 stroke-card' : 'fill-person-2 stroke-card'} strokeWidth={2}>
          <title>{`${formatDayRecent(point.day, today)}: ${formatDecimal(point.value, metric.digits)}${unit ? ` ${unit}` : ''}`}</title>
        </circle>
      ))}
    </ChartFrame>
  )
}

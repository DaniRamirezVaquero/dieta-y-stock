import { addDays, daysBetween, formatDayRecent } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { columnSeries, type BodyMetric, type Evolution } from '@/lib/readerView'

// La gráfica de «Evolución»: en el peso, todos los pesajes (puntos), su tendencia (línea) y las visitas (aros); en las
// demás medidas, solo lo medido. `span` sombrea una dieta. Escala de tiempo real, alineada con la banda de dietas.
type Props = {
  evo: Evolution
  metric: BodyMetric
  width: number
  height: number
  span?: { from: string; to: string } | null
  // Hueco a la izquierda para las cifras del eje: el mismo que deben dejar la banda de dietas y la tabla.
  left?: number
}

const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10]
const MAX_TICKS = 5
const PAD_Y = 14
const PAD_RIGHT = 12
// Alto de la fila de meses bajo la gráfica y hueco mínimo entre dos rótulos.
const AXIS_H = 18
const MONTH_GAP = 46
const MONTH_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

// El primer día de cada mes del periodo, saltando los que se montarían.
function monthTicks(evo: Pick<Evolution, 'from' | 'to'>, width: number, left: number): Array<{ x: number; label: string }> {
  const ticks: Array<{ x: number; label: string }> = []
  let year = Number(evo.from.slice(0, 4))
  let month = Number(evo.from.slice(5, 7))
  for (;;) {
    const day = `${year}-${String(month).padStart(2, '0')}-01`
    if (day > evo.to) return ticks
    if (day >= evo.from) {
      const x = dayX(evo, width, left, day)
      const previous = ticks.at(-1)
      if (x + 24 <= width && (!previous || x - previous.x >= MONTH_GAP)) ticks.push({ x, label: MONTH_SHORT[month - 1] })
    }
    month = (month % 12) + 1
    if (month === 1) year += 1
  }
}

// Las líneas del eje: de 3 a 6 cifras redondas que envuelven los valores.
export function axisTicks(values: readonly number[]): number[] {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const step = STEPS.find((candidate) => (max - min) / candidate <= MAX_TICKS) ?? STEPS[STEPS.length - 1]
  const low = Math.floor(min / step - 0.3) * step
  const high = Math.ceil(max / step + 0.3) * step
  return Array.from({ length: Math.round((high - low) / step) + 1 }, (_, index) => Math.round((low + index * step) * 10) / 10)
}

// En qué x cae un día: lo usan también la banda de dietas y los rótulos de debajo.
export const dayX = (evo: Pick<Evolution, 'from' | 'to'>, width: number, left: number, day: string): number =>
  left + (daysBetween(evo.from, day) / Math.max(1, daysBetween(evo.from, evo.to))) * (width - left - PAD_RIGHT)

export function EvolutionChart({ evo, metric, width, height, span, left = 40 }: Props) {
  const isWeight = metric.id === 'weight'
  const marks = columnSeries(evo, metric.id).filter((point) => point.day >= evo.from)
  const points = isWeight ? evo.weights : marks
  const line = isWeight ? evo.trend.map((point) => ({ day: point.day, value: point.trendKg })) : marks
  if (points.length === 0) return <p className="text-body text-muted-foreground">Aún no hay medidas de {metric.label.toLowerCase()}.</p>
  const ticks = axisTicks(points.map((point) => point.value))
  const low = ticks[0]
  const high = ticks[ticks.length - 1]
  const x = (day: string) => dayX(evo, width, left, day)
  const y = (value: number) => PAD_Y + (1 - (value - low) / (high - low)) * (height - PAD_Y * 2)
  const first = points[0]
  const last = points[points.length - 1]
  const text = (value: number) => `${formatDecimal(value, 1)} ${metric.unit}`
  return (
    <svg
      viewBox={`0 0 ${width} ${height + AXIS_H}`}
      className="block w-full"
      role="img"
      aria-label={`${metric.label}: de ${text(first.value)} el ${formatDayRecent(first.day, evo.to)} a ${text(last.value)} el ${formatDayRecent(last.day, evo.to)}`}
    >
      {span && <rect x={x(span.from)} y={0} width={Math.max(2, x(span.to < evo.to ? addDays(span.to, 1) : evo.to) - x(span.from))} height={height} className="fill-primary/10" />}
      {monthTicks(evo, width, left).map((tick) => (
        <text key={tick.x} x={tick.x} y={height + 13} className="fill-muted-foreground text-[12px]">
          {tick.label}
        </text>
      ))}
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={left} x2={width - PAD_RIGHT} y1={y(tick)} y2={y(tick)} className="stroke-border" strokeWidth={1} />
          <text x={left - 8} y={y(tick)} dy="0.35em" textAnchor="end" className="fill-muted-foreground text-[12px] tabular-nums">
            {formatDecimal(tick, 1)}
          </text>
        </g>
      ))}
      {isWeight && points.map((point) => <circle key={point.day} cx={x(point.day)} cy={y(point.value)} r={2} className="fill-muted-foreground/60" />)}
      {line.length > 1 && (
        <polyline points={line.map((point) => `${x(point.day).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ')} fill="none" className="stroke-primary" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      )}
      {marks.map((point) => (
        <circle key={point.day} cx={x(point.day)} cy={y(point.value)} r={5} className="fill-card stroke-foreground" strokeWidth={1.8} />
      ))}
    </svg>
  )
}

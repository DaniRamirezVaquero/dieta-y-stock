import { formatDayRecent } from '@/lib/dates'
import type { ReaderReport } from '@/lib/readerReport'
import { weightTrend } from '@/lib/readerView'
import { num } from './format'

// El peso bajo las columnas de los días: pesajes (puntos), tendencia (línea) y visitas (aros). Las x van en % para que
// cada punto caiga en el centro de su columna sea cual sea el ancho.
export function WeightOverlay({ report, dates, height }: { report: ReaderReport; dates: readonly string[]; height: number }) {
  const at = new Map(dates.map((date, index) => [date, ((index + 0.5) / dates.length) * 100]))
  const points = report.measurements.filter((item) => at.has(item.day))
  if (points.length === 0) return null
  const line = weightTrend(report.measurements).filter((item) => at.has(item.day))
  const values = [...points.map((item) => item.weightKg), ...line.map((item) => item.trendKg)]
  const low = Math.min(...values)
  const range = Math.max(0.4, Math.max(...values) - low)
  const y = (value: number) => 20 + (1 - (value - low) / range) * (height - 40)
  const x = (day: string) => `${at.get(day)}%`
  const first = points[0]
  const last = points[points.length - 1]
  const label = (item: typeof first, below: boolean) => (
    <text x={x(item.day)} y={y(item.weightKg) + (below ? 19 : -10)} textAnchor="middle" className="fill-foreground text-[13px] font-bold tabular-nums">
      {num(item.weightKg)}
    </text>
  )
  return (
    <svg
      className="pointer-events-none absolute inset-x-0 bottom-0 w-full overflow-visible"
      height={height}
      role="img"
      aria-label={`Peso: de ${num(first.weightKg)} kg el ${formatDayRecent(first.day, report.today)} a ${num(last.weightKg)} kg el ${formatDayRecent(last.day, report.today)}`}
    >
      {points.map((item) => (
        <circle key={item.day} cx={x(item.day)} cy={y(item.weightKg)} r={3.5} className="fill-muted-foreground/50" />
      ))}
      {line.slice(1).map((item, index) => (
        <line key={item.day} x1={x(line[index].day)} y1={y(line[index].trendKg)} x2={x(item.day)} y2={y(item.trendKg)} className="stroke-primary" strokeWidth={2.5} strokeLinecap="round" />
      ))}
      {points
        .filter((item) => item.visit)
        .map((item) => (
          <circle key={item.day} cx={x(item.day)} cy={y(item.weightKg)} r={6} className="fill-none stroke-foreground" strokeWidth={1.6} />
        ))}
      {label(first, false)}
      {last !== first && label(last, true)}
    </svg>
  )
}

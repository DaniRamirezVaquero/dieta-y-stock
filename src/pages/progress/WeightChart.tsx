import { makeScale } from '@/lib/chartScale'
import { formatDayRecent } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { periodStart, PERIOD_OPTIONS, type ChartPeriod } from '@/lib/measureStats'
import type { TrendPoint } from '@/lib/weightTrend'
import { Segmented } from '@/components/Segmented'
import { cn } from '@/lib/utils'
import { Info } from 'lucide-react'
import { ChartFrame } from './ChartFrame'

type WeightChartProps = {
  series: TrendPoint[]
  today: string
  person: 1 | 2
  name: string
  period: ChartPeriod
  onPeriodChange: (period: ChartPeriod) => void
  // Sin ritmo fiable aún no hay línea: solo los pesajes.
  showTrend: boolean
  female: boolean
}

// Pesajes diarios en gris tenue y, encima, la línea de tendencia; un anillo marca los días de Tanita.
export function WeightChart({ series, today, person, name, period, onPeriodChange, showTrend, female }: WeightChartProps) {
  const from = periodStart(period, today)
  const shown = from === null ? series : series.filter((point) => point.day >= from)
  const first = shown[0]
  const last = shown.at(-1)
  const lineColor = person === 1 ? 'stroke-person-1' : 'stroke-person-2'
  const fillColor = person === 1 ? 'fill-person-1' : 'fill-person-2'
  const scale = makeScale(first?.day ?? today, last?.day ?? today, shown.flatMap((point) => (showTrend ? [point.weightKg, point.trendKg] : [point.weightKg])))
  const range = first && last ? `de ${formatDecimal(first.weightKg)} a ${formatDecimal(last.weightKg)} kg` : 'sin pesajes'
  const line = shown.map((point) => `${scale.x(point.day).toFixed(1)},${scale.y(point.trendKg).toFixed(1)}`).join(' ')

  return (
    <div className="flex flex-col gap-3">
      <Segmented label="Periodo" options={PERIOD_OPTIONS} value={period} onChange={onPeriodChange} />
      {first && last ? (
        <ChartFrame
          scale={scale}
          start={first.day}
          end={last.day}
          today={today}
          ariaLabel={`Peso de ${name}, ${PERIOD_OPTIONS.find((option) => option.value === period)?.label.toLowerCase()}: pesajes diarios${showTrend ? ' y tendencia' : ''}, ${range}`}
        >
          {shown.map((point) => (
            <g key={point.day}>
              <circle cx={scale.x(point.day)} cy={scale.y(point.weightKg)} r={3} className="fill-muted-foreground/70">
                <title>{`${formatDayRecent(point.day, today)}: ${formatDecimal(point.weightKg)} kg${point.tanita ? ' (Tanita)' : ''}`}</title>
              </circle>
              {point.tanita && <circle cx={scale.x(point.day)} cy={scale.y(point.weightKg)} r={5} fill="none" className="stroke-foreground" strokeWidth={1.5} />}
            </g>
          ))}
          {showTrend && shown.length > 1 && (
            <polyline points={line} pathLength={1} fill="none" className={cn('chart-line', lineColor)} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          )}
          {showTrend && last && (
            <>
              <circle cx={scale.x(last.day)} cy={scale.y(last.trendKg)} r={4.5} className={cn(fillColor, 'stroke-card')} strokeWidth={2} />
              <text x={scale.x(last.day) - 8} y={scale.y(last.trendKg) - 10} textAnchor="end" className="fill-foreground text-[12px] font-bold tabular-nums">
                {formatDecimal(last.trendKg)} kg
              </text>
            </>
          )}
        </ChartFrame>
      ) : (
        <p className="text-body text-muted-foreground">No hay pesajes en este periodo.</p>
      )}
      <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-label font-normal text-muted-foreground">
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-muted-foreground/70" />
          Pesaje del día (kg)
        </li>
        <li className="inline-flex items-center gap-1.5">
          {showTrend ? (
            <>
              <span aria-hidden className={cn('h-0.5 w-[18px] rounded-full', person === 1 ? 'bg-person-1' : 'bg-person-2')} />
              Tendencia
            </>
          ) : (
            'La línea sale con más datos'
          )}
        </li>
        {shown.some((point) => point.tanita) && (
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-full border-[1.5px] border-foreground" />
            Día de Tanita
          </li>
        )}
      </ul>
      <p className="flex gap-1.5 text-label font-normal text-muted-foreground">
        <Info className="mt-px size-4 shrink-0" strokeWidth={1.9} aria-hidden />
        <span>El peso de un día varía hasta 1–1,5 kg por agua y sal; mira la línea.</span>
      </p>
      {female && (
        <p className="flex gap-1.5 text-label font-normal text-muted-foreground">
          <Info className="mt-px size-4 shrink-0" strokeWidth={1.9} aria-hidden />
          <span>Puede subir ~0,5 kg antes de la regla.</span>
        </p>
      )}
    </div>
  )
}

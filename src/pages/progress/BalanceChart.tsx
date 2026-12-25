import { makeScale } from '@/lib/chartScale'
import { formatDayRecent } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { cn } from '@/lib/utils'
import type { TrendPoint } from '@/lib/weightTrend'
import { ChartFrame } from './ChartFrame'

type Props = {
  points: TrendPoint[]
  from: string
  today: string
  person: 1 | 2
  // Días fuera del plan que se marcan detrás de los pesajes.
  offDays?: string[]
}

export function BalanceChart({ points, from, today, person, offDays }: Props) {
  const scale = makeScale(from, today, points.flatMap((point) => [point.weightKg, point.trendKg]))
  const step = scale.x(today) - scale.x(from)
  const width = Math.max(4, Math.min(10, step / 28 - 1.5))
  const top = scale.y(scale.max)
  const line = points.map((point) => `${scale.x(point.day).toFixed(1)},${scale.y(point.trendKg).toFixed(1)}`).join(' ')
  const marked = offDays?.filter((day) => day >= from && day <= today) ?? []
  const label = `Peso de cada día y tendencia en las últimas 4 semanas${offDays ? `, con ${marked.length} ${marked.length === 1 ? 'día' : 'días'} fuera del plan marcados` : ''}`
  return (
    <div className="flex flex-col gap-2">
      <ChartFrame scale={scale} start={from} end={today} today={today} ariaLabel={label}>
        {marked.map((day) => (
          <rect key={day} data-off-day x={scale.x(day) - width / 2} y={top} width={width} height={scale.y(scale.min) - top} rx={3} className="fill-warning-soft" />
        ))}
        {points.map((point) => (
          <circle key={point.day} cx={scale.x(point.day)} cy={scale.y(point.weightKg)} r={3} className="fill-muted-foreground/50">
            <title>{`${formatDayRecent(point.day, today)}: ${formatDecimal(point.weightKg)} kg`}</title>
          </circle>
        ))}
        {points.length > 1 && (
          <polyline points={line} pathLength={1} fill="none" className={person === 1 ? 'chart-line stroke-person-1' : 'chart-line stroke-person-2'} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        )}
      </ChartFrame>
      <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-label font-normal text-muted-foreground">
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-muted-foreground/50" />
          Báscula
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn('h-[3px] w-[18px] rounded-full', person === 1 ? 'bg-person-1' : 'bg-person-2')} />
          Tendencia
        </li>
        {offDays && (
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-3.5 w-2.5 rounded-[3px] border border-warning bg-warning-soft" />
            Día fuera del plan
          </li>
        )}
      </ul>
    </div>
  )
}

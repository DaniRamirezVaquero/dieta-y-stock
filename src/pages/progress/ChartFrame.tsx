import type { ReactNode } from 'react'
import { CHART, type ChartScale } from '@/lib/chartScale'
import { addDays, daysBetween, formatDayRecent } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'

type ChartFrameProps = {
  scale: ChartScale
  start: string
  end: string
  today: string
  ariaLabel: string
  digits?: number
  children: ReactNode
}

const X_LABELS_Y = CHART.height - 10

// Ejes de una gráfica de «Progreso»: líneas y cifras del eje vertical y tres fechas abajo. Las marcas van dentro.
export function ChartFrame({ scale, start, end, today, ariaLabel, digits = 0, children }: ChartFrameProps) {
  // Con marcas de medio kilo, sin decimales se repetirían («77, 78, 78, 79»): los que pida el paso.
  const needed = scale.ticks.some((tick) => !Number.isInteger(tick)) ? (scale.ticks.some((tick) => !Number.isInteger(Math.round(tick * 1e6) / 1e5)) ? 2 : 1) : 0
  const decimals = Math.max(digits, needed)
  const middleDay = addDays(start, Math.round(daysBetween(start, end) / 2))
  const labels = start === end ? [{ day: end, anchor: 'end' as const }] : [
    { day: start, anchor: 'start' as const },
    { day: middleDay, anchor: 'middle' as const },
    { day: end, anchor: 'end' as const },
  ]
  return (
    <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img" aria-label={ariaLabel} className="block h-auto w-full">
      {scale.ticks.map((tick) => (
        <g key={tick}>
          <line x1={CHART.left} x2={CHART.width - CHART.right} y1={scale.y(tick)} y2={scale.y(tick)} className="stroke-border" strokeWidth={1} />
          <text x={CHART.left - 6} y={scale.y(tick) + 4} textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
            {decimals > 0 ? tick.toLocaleString('es-ES', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : formatDecimal(tick, 0)}
          </text>
        </g>
      ))}
      {labels.map((label) => (
        <text
          key={label.day}
          x={label.anchor === 'start' ? CHART.left : label.anchor === 'end' ? CHART.width - CHART.right : scale.x(label.day)}
          y={X_LABELS_Y}
          textAnchor={label.anchor}
          className="fill-muted-foreground text-[11px] tabular-nums"
        >
          {formatDayRecent(label.day, today)}
        </text>
      ))}
      {children}
    </svg>
  )
}

import type { FoodDay, FoodTargets } from '@/lib/foodProgress'
import { isoWeekday } from '@/lib/dates'
import { lowProtein } from '@/lib/foodProgress'
import { cn } from '@/lib/utils'

const WEEKDAY_INITIAL = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
const dayLabel = (date: string): string => `${WEEKDAY_INITIAL[isoWeekday(date) - 1]} ${Number(date.slice(8, 10))}`

type ProteinChartProps = {
  days: FoodDay[]
  target: FoodTargets
  person: 1 | 2
  // 7 días: una etiqueta por barra; 4 semanas: solo los lunes y sin cifras (las barras son estrechas).
  dense: boolean
  ariaLabel: string
}

const WIDTH = 330
const BASE = 160
const TOP = 24
const SIDE = 8

// Proteína por día frente al objetivo (discontinua) y el mínimo (punteada). Solo se rotulan las cifras que importan: los días por debajo
// del objetivo y los incompletos, que van en contorno discontinuo y no entran en la media.
export function ProteinChart({ days, target, person, dense, ariaLabel }: ProteinChartProps) {
  const top = Math.max(target.proteinG, ...days.map((day) => day.eaten?.protein ?? 0)) * 1.08
  const y = (value: number) => BASE - (value / top) * (BASE - TOP)
  const step = (WIDTH - SIDE * 2) / days.length
  const barW = Math.min(24, step * 0.55)
  const minShown = Math.round(target.proteinMinG) < Math.round(target.proteinG)
  const fill = person === 1 ? 'fill-person-1' : 'fill-person-2'
  return (
    <svg viewBox={`0 0 ${WIDTH} 200`} role="img" aria-label={ariaLabel} className="block h-auto w-full">
      {days.map((day, index) => {
        const centre = SIDE + step * index + step / 2
        const protein = day.eaten?.protein ?? null
        const low = day.state === 'complete' && protein !== null && lowProtein(protein, target.proteinG)
        const incomplete = day.state === 'incomplete'
        const showLabel = !dense || isoWeekday(day.date) === 1
        return (
          <g key={day.date}>
            {protein !== null && protein > 0 && day.state !== 'empty' && (
              <rect
                x={centre - barW / 2}
                y={y(protein)}
                width={barW}
                height={BASE - y(protein)}
                rx={Math.min(4, barW / 2)}
                className={cn(incomplete ? 'fill-secondary stroke-muted-foreground' : fill)}
                strokeWidth={incomplete ? 1.2 : 0}
                strokeDasharray={incomplete ? '3 3' : undefined}
              >
                <title>{`${dayLabel(day.date)}: ${Math.round(protein)} g${incomplete ? ' (día incompleto)' : ''}`}</title>
              </rect>
            )}
            {!dense && protein !== null && (low || incomplete) && (
              <text x={centre} y={y(protein) - 6} textAnchor="middle" className={cn('fill-foreground text-[11px] tabular-nums', low && 'text-[12px] font-bold')}>
                {Math.round(protein)}
              </text>
            )}
            {showLabel && (
              <text x={centre} y={176} textAnchor="middle" className={cn('text-[11px] tabular-nums', day.state === 'empty' ? 'fill-muted-foreground/60' : 'fill-muted-foreground')}>
                {dayLabel(day.date)}
              </text>
            )}
            {!dense && incomplete && (
              <text x={centre} y={190} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                incompleto
              </text>
            )}
          </g>
        )
      })}
      <line x1={SIDE} x2={WIDTH - SIDE} y1={y(target.proteinG)} y2={y(target.proteinG)} className="stroke-foreground" strokeWidth={1.5} strokeDasharray="6 4" />
      {minShown && (
        <line x1={SIDE} x2={WIDTH - SIDE} y1={y(target.proteinMinG)} y2={y(target.proteinMinG)} className="stroke-muted-foreground" strokeWidth={1.5} strokeDasharray="2 3" />
      )}
    </svg>
  )
}

type SparkProps = { days: FoodDay[]; macro: 'kcal' | 'carbs' | 'fat'; reference: number; person: 1 | 2 }

const SPARK_W = 112
const SPARK_H = 30
const SPARK_LINE = 6

// Mini barras diarias de un macro: la línea de arriba es el objetivo; el día incompleto va en contorno discontinuo.
export function Spark({ days, macro, reference, person }: SparkProps) {
  const step = SPARK_W / days.length
  const barW = Math.max(2, step * 0.75)
  const fill = person === 1 ? 'fill-person-1' : 'fill-person-2'
  return (
    <svg viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} aria-hidden className="block h-[26px] w-24">
      {days.map((day, index) => {
        const value = day.eaten?.[macro] ?? 0
        if (day.state === 'empty' || value <= 0) return null
        const height = Math.min(SPARK_H, (value / reference) * (SPARK_H - SPARK_LINE))
        const incomplete = day.state === 'incomplete'
        return (
          <rect
            key={day.date}
            x={index * step}
            y={SPARK_H - height}
            width={barW}
            height={height}
            rx={2}
            className={incomplete ? 'fill-secondary stroke-muted-foreground' : fill}
            strokeWidth={incomplete ? 1 : 0}
            strokeDasharray={incomplete ? '2 2' : undefined}
          />
        )
      })}
      <line x1={0} x2={SPARK_W} y1={SPARK_LINE} y2={SPARK_LINE} className="stroke-foreground" strokeWidth={1.5} strokeDasharray="6 4" />
    </svg>
  )
}

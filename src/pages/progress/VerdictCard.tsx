import { Minus, TrendingDown, TrendingUp, TriangleAlert } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { type Verdict, type WeeklyRate } from '@/lib/weightTrend'
import { cn } from '@/lib/utils'

type VerdictCardProps = { verdict: Verdict; rate: WeeklyRate }

const RATE_ICON_THRESHOLD = 0.02

// Arriba de «Progreso»: el veredicto en una frase, el peso de tendencia en grande y su ritmo.
export function VerdictCard({ verdict, rate }: VerdictCardProps) {
  const warning = verdict.tone === 'warning'
  const reliable = rate.status === 'ok'
  const RateIcon = !reliable ? Minus : rate.kgPerWeek < -RATE_ICON_THRESHOLD ? TrendingDown : rate.kgPerWeek > RATE_ICON_THRESHOLD ? TrendingUp : Minus
  return (
    <Card className={cn(warning && 'bg-warning-soft text-warning-foreground')}>
      <h2 className="flex items-start gap-2 text-title text-balance">
        {warning && <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />}
        {verdict.title}
      </h2>
      {rate.trendKg !== null && (
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
          <p className="whitespace-nowrap text-[44px] leading-none font-extrabold tracking-tight tabular-nums">
            <span className="sr-only">Peso de tendencia: </span>
            {formatDecimal(rate.trendKg, 1)}
            <small className="text-lg font-semibold text-muted-foreground"> kg</small>
          </p>
          {reliable && (
            <p className="flex items-start gap-1.5 tabular-nums">
              <RateIcon className="mt-0.5 size-[18px] shrink-0" strokeWidth={1.9} aria-hidden />
              <span>
                <b>{formatSigned(rate.kgPerWeek, 2)} kg/sem</b>
                <br />
                <span className="text-label font-normal text-muted-foreground">{formatSigned(rate.pctPerWeek, 2)} %/sem · 14 días</span>
              </span>
            </p>
          )}
        </div>
      )}
      {verdict.detail && <p className={cn('text-label font-normal', warning ? 'text-warning-foreground' : 'text-muted-foreground')}>{verdict.detail}</p>}
      {rate.trendKg !== null && <p className="text-label font-normal text-muted-foreground">El peso que ves es la tendencia, no el de hoy.</p>}
    </Card>
  )
}

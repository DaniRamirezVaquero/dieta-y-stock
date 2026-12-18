import { ChevronRight, Minus, TrendingDown, TrendingUp } from 'lucide-react'
import { Link } from 'react-router'
import { MISSING_TEXT } from '@/components/TargetSummary'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { buildProgressView } from '@/lib/progressView'
import { formatDay, daysBetween } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { targetFor } from '@/lib/targets'
import { hasWeighInOn } from '@/lib/weighReminder'
import type { DailyActivity } from '@/lib/activity'
import type { Member } from '@/lib/household'
import type { Measurement, Profile } from '@/lib/profiles'
import type { TargetPeriod } from '@/lib/targetPeriods'
import { profilePath, progressPath, weighPath } from '@/routes/paths'

export function PersonSummary({ member, profile, measurements, activity, periods, today, canEdit }: {
  member: Member; profile: Profile | null; measurements: Measurement[]; activity: DailyActivity[] | null; periods: TargetPeriod[]; today: string; canEdit: boolean
}) {
  const now = new Date(`${today}T12:00:00`)
  const view = buildProgressView(profile, measurements, activity, periods, today, now)
  const latest = view.series.at(-1)
  const rate = view.rate
  const TrendIcon = rate.status !== 'ok' ? Minus : rate.kgPerWeek < -0.02 ? TrendingDown : rate.kgPerWeek > 0.02 ? TrendingUp : Minus
  const status = targetFor(profile, measurements, now, activity, periods)
  const nextReview = profile?.nextReviewOn
  const daysToReview = nextReview ? daysBetween(today, nextReview) : null

  return (
    <Card className="gap-3 p-4">
      <Link to={progressPath(member.userId)} aria-label={`Progreso de ${member.displayName}`} className="block min-w-0 rounded-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <p className="truncate text-section" title={member.displayName}>{member.displayName}</p>
        {latest ? <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
          <p className="text-[40px] leading-none font-extrabold tracking-tight tabular-nums">{formatDecimal(latest.weightKg, 1)} <small className="text-label font-normal text-muted-foreground">kg</small></p>
          <p className="flex min-w-0 items-center gap-1.5 text-label tabular-nums text-muted-foreground">
            <TrendIcon aria-hidden className="size-5 shrink-0" />
            {rate.status === 'ok' ? <span>{formatSigned(rate.kgPerWeek, 2)} kg/sem · {formatSigned(rate.pctPerWeek, 2)} %/sem</span> : <span>Tendencia semanal: aún faltan datos</span>}
          </p>
        </div> : <div className="mt-2"><p className="text-title">Sin datos aún</p><p className="text-body text-muted-foreground">Cuando apuntes un peso, aparecerá aquí tu progreso.</p></div>}
        <div className="mt-3">
          <div className="rounded-inner bg-secondary p-2.5">
            <p className="text-label text-muted-foreground">Objetivo de hoy</p>
            {status.status === 'ready' ? <><p className="text-quantity tabular-nums">{formatDecimal(status.target.kcal, 0)} <small className="text-label font-normal text-muted-foreground">kcal</small></p><p className="text-label tabular-nums text-muted-foreground">P {status.target.proteinG} g · G {status.target.fatG} g · H {status.target.carbsG} g</p></> : <p className="text-body text-muted-foreground">{MISSING_TEXT[status.status]}</p>}
          </div>
        </div>
        {nextReview && <p className="mt-3 flex flex-wrap items-center gap-2 text-label text-muted-foreground">Próxima revisión: {formatDay(nextReview)}{daysToReview !== null && <span className="rounded-full bg-secondary px-2 py-1 tabular-nums">{daysToReview === 0 ? 'hoy' : daysToReview > 0 ? `en ${daysToReview} días` : `hace ${Math.abs(daysToReview)} días`}</span>}</p>}
      </Link>
      <Link to={profilePath(member.userId)} aria-label={`Perfil de ${member.displayName}`} className="flex min-h-11 items-center justify-between gap-2 rounded-inner text-body font-[650] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <span className="min-w-0 truncate">Perfil y objetivo</span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} />
      </Link>
      {!hasWeighInOn(measurements, today) && canEdit && <Button asChild type="button" variant="outline" className="self-start"><Link to={weighPath(member.userId)}>Apuntar peso de hoy</Link></Button>}
    </Card>
  )
}

import { CalendarCheck, ChevronRight, Minus, Plus, TrendingDown, TrendingUp } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { buildProgressView } from '@/lib/progressView'
import { daysBetween } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { targetFor } from '@/lib/targets'
import { hasWeighInOn } from '@/lib/weighReminder'
import type { DailyActivity } from '@/lib/activity'
import type { Member } from '@/lib/household'
import type { Measurement, Profile } from '@/lib/profiles'
import type { TargetPeriod } from '@/lib/targetPeriods'
import { profilePath, progressPath, weighPath } from '@/routes/paths'

export function PersonSummary({ member, profile, measurements, activity, periods, today, canEdit }: {
  member: Member
  profile: Profile | null
  measurements: Measurement[]
  activity: DailyActivity[] | null
  periods: TargetPeriod[]
  today: string
  canEdit: boolean
}) {
  const now = new Date(`${today}T12:00:00`)
  const view = buildProgressView(profile, measurements, activity, periods, today, now)
  const latest = view.series.at(-1)
  const rate = view.rate
  const direction = rate.status === 'ok' ? (rate.kgPerWeek < -0.02 ? 'Bajando' : rate.kgPerWeek > 0.02 ? 'Subiendo' : 'Estable') : 'Aún faltan datos'
  const TrendIcon = direction === 'Bajando' ? TrendingDown : direction === 'Subiendo' ? TrendingUp : Minus
  const trendDescription = rate.status === 'ok' ? `${direction} · ${formatSigned(rate.kgPerWeek, 1)} kg/sem` : direction
  const target = targetFor(profile, measurements, now, activity, periods)
  const nextReview = profile?.nextReviewOn
  const daysToReview = nextReview ? daysBetween(today, nextReview) : null
  const reviewLabel = nextReview
    ? new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${nextReview}T12:00:00`)).replace(',', '').replace('.', '')
    : null
  const personPath = progressPath(member.userId)

  return (
    <Card className="gap-0 p-3.5">
      <Link to={personPath} aria-label={`Progreso de ${member.displayName}`} className="block min-w-0 rounded-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${member.color === 'p2' ? 'bg-person-2' : 'bg-person-1'}`} />
            <p title={member.displayName} className={`min-w-0 truncate text-body font-[650] ${member.color === 'p2' ? 'text-person-2' : 'text-person-1'}`}>{member.displayName}</p>
          </span>
          <span className="inline-flex shrink-0 items-center text-label font-[650]">Progreso <ChevronRight aria-hidden className="size-4" strokeWidth={1.9} /></span>
        </div>
        {latest ? (
          <>
            <div className="mt-3 flex min-w-0 items-center justify-between gap-2">
              <p className="shrink-0 text-[40px] leading-none font-extrabold tracking-tight tabular-nums">{formatDecimal(latest.weightKg, 1)} <small className="text-label font-normal text-muted-foreground">kg</small></p>
              <div className="flex min-w-0 flex-col items-end gap-1 text-right">
                <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-secondary px-2 py-1 text-label tabular-nums whitespace-nowrap">
                  <TrendIcon aria-hidden className="size-3.5 shrink-0" />{trendDescription}
                </span>
                <span className="text-label text-muted-foreground">últimas 4 semanas</span>
              </div>
            </div>
            <div className="mt-3 rounded-inner bg-secondary p-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <p className="text-label text-muted-foreground">Objetivo de hoy</p>
                {target.status === 'ready' && <p className="text-quantity tabular-nums">{formatDecimal(target.target.kcal, 0)} <small className="text-label font-normal text-muted-foreground">kcal</small></p>}
              </div>
              {target.status === 'ready' ? (
                <div className="mt-1 flex flex-wrap gap-x-3 text-label tabular-nums text-muted-foreground">
                  <span><b className="text-foreground">P</b> {target.target.proteinG} g</span>
                  <span><b className="text-foreground">H</b> {target.target.carbsG} g</span>
                  <span><b className="text-foreground">G</b> {target.target.fatG} g</span>
                </div>
              ) : <p className="mt-1 text-label text-muted-foreground">{target.status === 'missingProfile' ? 'Completa tu perfil para calcular el objetivo.' : 'Añade una medida para calcular el objetivo.'}</p>}
            </div>
            {nextReview && <p className="mt-3 flex flex-wrap items-center gap-1.5 text-label text-muted-foreground"><CalendarCheck aria-hidden className="size-4 shrink-0" />Próxima revisión: <b className="font-[650] text-foreground">{reviewLabel}</b>{daysToReview !== null && <span className="rounded-full bg-secondary px-2 py-1 tabular-nums">{daysToReview === 0 ? 'hoy' : daysToReview > 0 ? `en ${daysToReview} ${daysToReview === 1 ? 'día' : 'días'}` : `hace ${Math.abs(daysToReview)} días`}</span>}</p>}
          </>
        ) : (
          <div className="mt-3">
            <p className="text-title">Aún no hay peso</p>
            <p className="mt-1 text-body text-muted-foreground">Con la primera medida calculamos su objetivo diario y empezamos a ver la tendencia.</p>
            <p className="mt-3 flex items-center gap-1.5 text-label text-muted-foreground"><CalendarCheck aria-hidden className="size-4" />Próxima revisión: <b className="font-[650] text-foreground">sin fecha</b></p>
          </div>
        )}
      </Link>
      <Link to={profilePath(member.userId)} aria-label={`Perfil de ${member.displayName}`} className="mt-1 inline-flex min-h-9 items-center gap-1 self-start rounded-inner text-[11px] text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">Perfil y objetivo <ChevronRight aria-hidden className="size-3.5" /></Link>
      {!hasWeighInOn(measurements, today) && canEdit && <div className="mt-2 border-t border-border pt-3"><Button asChild type="button" variant={latest ? 'outline' : 'default'} className="w-full"><Link to={weighPath(member.userId)}><Plus aria-hidden />{latest ? 'Apuntar peso de hoy' : 'Apuntar el primer peso'}</Link></Button></div>}
    </Card>
  )
}

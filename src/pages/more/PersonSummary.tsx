import { useId } from 'react'
import { CalendarCheck, ChevronRight, Minus, Plus, TrendingDown, TrendingUp } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { buildProgressView } from '@/lib/progressView'
import { daysBetween } from '@/lib/dates'
import { RATE_ICON_THRESHOLD, RATE_WINDOW_DAYS } from '@/lib/weightTrend'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { targetFor } from '@/lib/targets'
import { hasWeighInOn } from '@/lib/weighReminder'
import type { DailyActivity } from '@/lib/activity'
import type { Member } from '@/lib/household'
import type { Measurement, Profile } from '@/lib/profiles'
import type { TargetPeriod } from '@/lib/targetPeriods'
import { profilePath, progressPath, weighPath } from '@/routes/paths'

function PersonName({ member }: { member: Member }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${member.color === 'p2' ? 'bg-person-2' : 'bg-person-1'}`} />
      <p title={member.displayName} className={`min-w-0 truncate text-body font-[650] ${member.color === 'p2' ? 'text-person-2' : 'text-person-1'}`}>{member.displayName}</p>
    </span>
  )
}

function ProfileLink({ member }: { member: Member }) {
  return (
    <Link to={profilePath(member.userId)} aria-label={`Perfil de ${member.displayName}`} className="mt-3 flex min-h-12 items-center justify-between gap-2 border-t border-border text-body font-[650] focus-visible:outline-2 focus-visible:outline-ring">Perfil y objetivo <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} /></Link>
  )
}

// #339: quien ha elegido no compartir su progreso. Su perfil sigue a mano: de él salen las raciones de casa.
export function PrivateSummary({ member }: { member: Member }) {
  return (
    <Card className="gap-0 p-3.5">
      <PersonName member={member} />
      <p className="mt-3 text-body text-muted-foreground">No comparte su progreso en casa.</p>
      <ProfileLink member={member} />
    </Card>
  )
}

export function PersonSummary({ own, member, profile, measurements, activity, periods, today, canEdit }: {
  member: Member
  profile: Profile | null
  measurements: Measurement[]
  activity: DailyActivity[] | null
  periods: TargetPeriod[]
  today: string
  canEdit: boolean
  own: boolean
}) {
  const now = new Date(`${today}T12:00:00`)
  const view = buildProgressView(profile, measurements, activity, periods, today, now, own)
  const latest = view.series.at(-1)
  // La misma cifra y el mismo veredicto que «Progreso»: aquí no se decide nada por cuenta propia.
  const { rate, verdict } = view
  const TrendIcon = rate.status !== 'ok' || Math.abs(rate.kgPerWeek) <= RATE_ICON_THRESHOLD ? Minus : rate.kgPerWeek < 0 ? TrendingDown : TrendingUp
  const figuresId = useId()
  const target = targetFor(profile, measurements, now, activity, periods)
  const nextReview = profile?.nextReviewOn
  const daysToReview = nextReview ? daysBetween(today, nextReview) : null
  const reviewLabel = nextReview
    ? new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${nextReview}T12:00:00`)).replace(',', '').replace('.', '')
    : null
  const personPath = progressPath(member.userId)

  return (
    <Card className="gap-0 p-3.5">
      <Link to={personPath} aria-label={`Progreso de ${member.displayName}`} aria-describedby={figuresId} className="block min-w-0 rounded-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <PersonName member={member} />
          <span className="inline-flex shrink-0 items-center text-label font-[650]">Progreso <ChevronRight aria-hidden className="size-4" strokeWidth={1.9} /></span>
        </div>
        <div id={figuresId}>
        {latest ? (
          <>
            <p className="mt-3 text-[40px] leading-none font-extrabold tracking-tight tabular-nums">
              {formatDecimal(latest.trendKg, 1)} <small className="text-label font-normal tracking-normal text-muted-foreground">kg de tendencia</small>
            </p>
            <p className="mt-2 flex items-start gap-1.5 text-body font-[650]">
              <TrendIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">{verdict.title}</span>
            </p>
            {rate.status === 'ok' && (
              <p className="text-label font-normal text-muted-foreground tabular-nums">
                {formatSigned(rate.kgPerWeek, 1)} kg/sem en {RATE_WINDOW_DAYS} días
              </p>
            )}
            <div className="mt-3 rounded-inner bg-secondary p-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <p className="text-label text-muted-foreground">Objetivo de hoy</p>
                {target.status === 'ready' && <p className="text-quantity tabular-nums">{formatDecimal(target.target.kcal, 0)} <small className="text-label font-normal text-muted-foreground">kcal</small></p>}
              </div>
              {target.status === 'ready' ? (
                <div className="mt-1 flex flex-wrap gap-x-3 text-label tabular-nums text-muted-foreground">
                  <span><b className="text-foreground">P</b> {target.target.proteinG} g</span>
                  <span><b className="text-foreground">G</b> {target.target.fatG} g</span>
                  <span><b className="text-foreground">H</b> {target.target.carbsG} g</span>
                </div>
              ) : <p className="mt-1 text-label text-muted-foreground">{target.status === 'missingProfile' ? own ? 'Completa tu perfil para calcular el objetivo.' : 'Falta completar el perfil para calcular el objetivo.' : 'Añade una medida para calcular el objetivo.'}</p>}
            </div>
            {nextReview && <p className="mt-3 flex flex-wrap items-center gap-1.5 text-label text-muted-foreground"><CalendarCheck aria-hidden className="size-4 shrink-0" />Próxima revisión: <b className="font-[650] text-foreground">{reviewLabel}</b>{daysToReview !== null && <span className="rounded-full bg-secondary px-2 py-1 tabular-nums">{daysToReview === 0 ? 'hoy' : daysToReview > 0 ? `en ${daysToReview} ${daysToReview === 1 ? 'día' : 'días'}` : `hace ${Math.abs(daysToReview)} días`}</span>}</p>}
          </>
        ) : (
          <div className="mt-3">
            <p className="text-title">Aún no hay peso</p>
            <p className="mt-1 text-body text-muted-foreground">{profile ? 'Con la primera medida calculamos el objetivo diario y empezamos a ver la tendencia.' : own ? 'Rellena el perfil y apunta un peso para tener objetivo y ver la tendencia.' : 'Con el perfil y un peso habrá objetivo y tendencia.'}</p>
            <p className="mt-3 flex items-center gap-1.5 text-label text-muted-foreground"><CalendarCheck aria-hidden className="size-4" />Próxima revisión: <b className="font-[650] text-foreground">sin fecha</b></p>
          </div>
        )}
        </div>
      </Link>
      <ProfileLink member={member} />
      {!hasWeighInOn(measurements, today) && canEdit && <div className="mt-2 border-t border-border pt-3"><Button asChild type="button" variant={latest ? 'outline' : 'default'} className="w-full"><Link to={weighPath(member.userId)}><Plus aria-hidden />{latest ? 'Apuntar peso de hoy' : 'Apuntar el primer peso'}</Link></Button></div>}
    </Card>
  )
}

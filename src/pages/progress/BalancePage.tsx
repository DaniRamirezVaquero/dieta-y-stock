import { ArrowLeft } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BalanceSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { loadBalanceDraft, saveBalanceDraft } from '@/lib/balanceDraft'
import { addDays, formatDayRecent, todayISO } from '@/lib/dates'
import type { ExtraMeal } from '@/lib/extraMeals'
import { fetchExtraMeals } from '@/lib/extraMealsApi'
import { loadFoodRange } from '@/lib/foodProgressData'
import type { RangeLoad } from '@/lib/mealRangeLoad'
import { balanceDays, balanceWindow, findPatterns, planSummary, scaleReport, weightSummary } from '@/lib/progressBalance'
import { isAnswered, type ProgressReview } from '@/lib/progressFeelings'
import { fetchProgressReviews } from '@/lib/progressReviews'
import { buildProgressView } from '@/lib/progressView'
import { cn } from '@/lib/utils'
import { PERSON_PARAM, progressPath, ROUTES } from '@/routes/paths'
import { PatternsStep, PlanStep, ScaleStep, WeightStep } from './BalanceSteps'
import { FeelingsStep } from './FeelingsStep'
import { KcalProposalReady } from './KcalProposalCard'
import { useKcalProposal } from './useKcalProposal'
import { useProgressData, type ProgressData } from './useProgressData'

type Step = 'weight' | 'plan' | 'patterns' | 'scale' | 'proposal' | 'feelings'
type Meals = { range: RangeLoad; extras: ExtraMeal[]; reviews: ProgressReview[] }
type FlowProps = { householdId: string; userId: string; today: string; data: ProgressData; meals: Meals }

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="outline" size="icon" aria-label="Volver" onClick={onClick}>
      <ArrowLeft strokeWidth={1.9} aria-hidden />
    </Button>
  )
}

function Steps({ index, total }: { index: number; total: number }) {
  return (
    <div className="flex gap-1.5" role="img" aria-label={`Paso ${index + 1} de ${total}`}>
      {Array.from({ length: total }, (_, step) => (
        <i key={step} className={cn('h-1.5 flex-1 rounded-full', step <= index ? 'bg-primary' : 'bg-secondary dark:bg-border')} />
      ))}
    </div>
  )
}

function BalanceFlow({ householdId, userId, today, data, meals }: FlowProps) {
  const navigate = useNavigate()
  const { members, profile, measurements, activity, periods } = data
  const { range, extras, reviews } = meals
  const [now] = useState(() => new Date(`${today}T12:00:00`))
  const progress = useMemo(() => buildProgressView(profile, measurements, activity, periods, today, now), [profile, measurements, activity, periods, today, now])
  const days = useMemo(() => balanceDays({ ...range, extras, userId, today, now }), [range, extras, userId, today, now])
  const summary = useMemo(() => planSummary(days), [days])
  const findings = useMemo(() => findPatterns(days), [days])
  const scale = useMemo(() => scaleReport({ series: progress.series, days, today, goal: profile?.goal ?? null }), [progress, days, today, profile])
  const kcal = useKcalProposal({ householdId, userId, profile, measurements, periods, activity, today, recomposition: progress.verdict.kind === 'recomposition', enabled: true, range })
  // La propuesta de cuando se abrió: al decidirla el paso no desaparece a mitad de recorrido.
  const [proposal] = useState(() => (kcal.state.kind === 'ready' ? kcal.state.proposal : null))
  const [decided, setDecided] = useState(false)
  const steps: Step[] = ['weight', 'plan', 'patterns', 'scale', ...(proposal ? (['proposal'] as const) : []), 'feelings']
  // Se vuelve al paso en el que se quedó (hoy); la propuesta puede haber desaparecido entretanto.
  const [index, setIndex] = useState(() => Math.min(loadBalanceDraft(userId, today).step, steps.length - 1))
  const step = steps[index]
  const { from, to } = balanceWindow(today)
  const person = members.find((item) => item.userId === userId)?.color === 'p2' ? 2 : 1
  const leave = () => void navigate(progressPath())
  const go = (next: number) => {
    setIndex(next)
    saveBalanceDraft(userId, today, { step: next })
    window.scrollTo(0, 0)
  }
  const next = () => go(index + 1)
  const decide = async (answer: Promise<boolean>) => {
    if (!(await answer)) return
    setDecided(true)
    next()
  }
  const range28 = `${formatDayRecent(from, today)} a ${formatDayRecent(to, today)}`
  const detail = step === 'scale' && scale.status === 'short' ? 'sin datos suficientes' : range28

  return (
    <>
      {/* La `key` hace que cada paso lleve el foco a su título. */}
      <PageHeader key={step} focusOnMount title="Cómo ha ido" subtitle={`Paso ${index + 1} de ${steps.length} · ${detail}`} action={<BackButton onClick={() => (index === 0 ? leave() : go(index - 1))} />} />
      <div className="flex flex-col gap-3">
        <Steps index={index} total={steps.length} />
        {step === 'weight' && (
          <WeightStep
            verdictTitle={progress.verdict.title}
            summary={weightSummary(progress.series, today)}
            rate={progress.rate}
            expectedKgPerWeek={progress.expectedKgPerWeek}
            points={progress.series.filter((point) => point.day >= from && point.day <= today)}
            today={today}
            person={person}
          />
        )}
        {step === 'plan' && <PlanStep summary={summary} />}
        {step === 'patterns' && <PatternsStep findings={findings} />}
        {step === 'scale' && <ScaleStep report={scale} today={today} person={person} />}
        {step === 'proposal' &&
          proposal &&
          (decided ? (
            <p className="text-body">Ya has respondido a la propuesta de ajuste.</p>
          ) : (
            <KcalProposalReady
              proposal={proposal}
              today={today}
              saving={kcal.saving}
              error={kcal.error}
              stacked
              note="La misma propuesta que sale en Progreso, con el mismo cálculo."
              onAccept={() => void decide(kcal.accept(proposal))}
              onDecline={() => void decide(kcal.decline())}
            />
          ))}
        {step === 'feelings' && (
          <FeelingsStep
            householdId={householdId}
            userId={userId}
            today={today}
            current={reviews.find((item) => item.reviewedOn === today) ?? null}
            previous={reviews.find((item) => item.reviewedOn < today && isAnswered(item)) ?? null}
            onDone={leave}
          />
        )}
        {step !== 'feelings' && (step !== 'proposal' || decided) && (
          <Button type="button" className="min-h-12" onClick={next}>
            Siguiente
          </Button>
        )}
      </div>
    </>
  )
}

function Failed({ onRetry, onBack }: { onRetry: () => void; onBack: () => void }) {
  return (
    <>
      <PageHeader title="Cómo ha ido" action={<BackButton onClick={onBack} />} />
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-body text-destructive">
          No hemos podido cargar la revisión. Vuelve a intentarlo en un momento.
        </p>
        <Button type="button" variant="outline" onClick={onRetry}>
          Reintentar
        </Button>
      </div>
    </>
  )
}

type MealsState = { status: 'loading' } | { status: 'failed' } | ({ status: 'ready' } & Meals)

function BalanceScreen({ householdId, userId, onRetry }: { householdId: string; userId: string; onRetry: () => void }) {
  const navigate = useNavigate()
  const [today] = useState(() => todayISO())
  const { state: data } = useProgressData(householdId, userId)
  const [meals, setMeals] = useState<MealsState>({ status: 'loading' })

  useEffect(() => {
    let active = true
    const { from } = balanceWindow(today)
    void Promise.all([
      loadFoodRange(householdId, today, new Date(`${today}T12:00:00`)),
      fetchExtraMeals(householdId, from, addDays(today, -1)),
      fetchProgressReviews(householdId, userId),
    ]).then(([range, extras, reviews]) => {
      if (!active) return
      if (range.error || extras.error || reviews.error) setMeals({ status: 'failed' })
      else setMeals({ status: 'ready', range: range.data, extras: extras.data, reviews: reviews.data })
    })
    return () => {
      active = false
    }
  }, [householdId, userId, today])

  const back = () => void navigate(progressPath())
  if (data.status === 'failed' || meals.status === 'failed') return <Failed onRetry={onRetry} onBack={back} />
  if (data.status === 'loading' || meals.status === 'loading') {
    return (
      <>
        <PageHeader title="Cómo ha ido" action={<BackButton onClick={back} />} />
        <BalanceSkeleton />
      </>
    )
  }
  return <BalanceFlow householdId={householdId} userId={userId} today={today} data={data} meals={meals} />
}

// «Cómo ha ido» (fase 99): la revisión guiada. Solo la propia persona; la de otra lleva a «Progreso».
export function BalancePage() {
  const auth = useAuth()
  const [params] = useSearchParams()
  const [attempt, setAttempt] = useState(0)
  if (auth.status !== 'signedIn' || !auth.membership) return null
  const meId = auth.session.user.id
  const asked = params.get(PERSON_PARAM)
  if (asked && asked !== meId) return <Navigate to={ROUTES.progress} replace />
  return <BalanceScreen key={attempt} householdId={auth.membership.householdId} userId={meId} onRetry={() => setAttempt((current) => current + 1)} />
}

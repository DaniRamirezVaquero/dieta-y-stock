import { ProfileSkeleton } from '@/components/screenSkeletons'
import { ArrowLeft, ChartLine, ChevronRight, SlidersHorizontal, UtensilsCrossed } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { FloatingNotice } from '@/components/FloatingNotice'
import { LeaveGuard } from '@/components/LeaveGuard'
import { PageHeader } from '@/components/PageHeader'
import { backFrom, useBackTarget } from '@/components/useBackTarget'
import { TargetBreakdown } from '@/components/TargetSummary'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { addDays, defaultDayCutoff, todayISO } from '@/lib/dates'
import { fetchFoodExclusions } from '@/lib/foodExclusionsData'
import { exclusionCountText } from '@/pages/exclusions/exclusionCount'
import { fetchFoods } from '@/lib/foods'
import { canSeeProgress, fetchMembers, type Member, type Membership } from '@/lib/household'
import {
  fetchDayCutoff,
  fetchMealTimes,
  fetchMeasurements,
  fetchProfiles,
  restoreKcalCorrection,
  saveDayCutoff,
  saveMealTimes,
  saveProfile,
  type Measurement,
  type Profile,
} from '@/lib/profiles'
import { formatSigned } from '@/lib/decimal'
import { DEFAULT_MEAL_TIMES, type MealTimes } from '@/lib/mealSchedule'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity, type DailyActivity } from '@/lib/activity'
import { targetFor } from '@/lib/targets'
import { rememberDayCutoff } from '@/pages/today/useAppNow'
import { TEXT_LINK } from '@/pages/today/textLink'
import { MealTimesForm } from '@/pages/profile/MealTimesForm'
import { proteinFoodsOf, type ProteinFood } from '@/pages/profile/mealSettings'
import { FirstSteps } from '@/pages/profile/FirstSteps'
import { ProfileForm, ProfileReadOnly, type ProfileFormHandle } from '@/pages/profile/ProfileForm'
import { KcalCorrectionCard } from '@/pages/profile/KcalCorrectionCard'
import { TargetOffer } from '@/pages/profile/TargetOffer'
import { shouldOfferRecommended } from '@/lib/recommendedTarget'
import { PeriodsSection } from '@/pages/profile/PeriodsSection'
import { ProgressSharing } from '@/pages/profile/ProgressSharing'
import { ReaderSection } from '@/pages/profile/ReaderSection'
import { fetchTargetPeriods, type TargetPeriod } from '@/lib/targetPeriods'
import { exclusionsPath, profilePath, progressPath, ROUTES, weighPath } from '@/routes/paths'
import { PlanLoadError } from '@/pages/plan/PlanLoadError'

type LoadState =
  | { status: 'loading' }
  | { status: 'failed' }
  | {
      status: 'ready'
      members: Member[]
      profile: Profile | null
      measurements: Measurement[]
      activity: DailyActivity[] | null
      periods: TargetPeriod[]
      proteinFoods: ProteinFood[]
      foodsFailed: boolean
      // Cuántos alimentos no come; null = no se pudo cargar.
      excludedCount: number | null
      mealTimes: MealTimes
      mealTimesError: string | null
      dayStart: string
    }

type SectionProps = { title: string; first?: boolean; children: React.ReactNode }

function Section({ title, first = false, children }: SectionProps) {
  return (
    <>
      <h2 className={first ? 'pb-2 text-section' : 'pt-[18px] pb-2 text-section'}>{title}</h2>
      {children}
    </>
  )
}

type ProfileContentProps = {
  membership: Membership
  member: Member
  canEdit: boolean
  profile: Profile | null
  measurements: Measurement[]
  activity: DailyActivity[] | null
  periods: TargetPeriod[]
  proteinFoods: ProteinFood[]
  foodsFailed: boolean
  excludedCount: number | null
  mealTimes: MealTimes
  mealTimesError: string | null
  dayStart: string
  meId: string
  otherName: string | null
  onSharingChange: (shares: boolean) => void
  onProfileSaved: (profile: Profile) => void
  onPeriodsChange: (update: (current: TargetPeriod[]) => TargetPeriod[]) => void
}

function ProfileContent({
  membership,
  member,
  canEdit,
  profile,
  measurements,
  activity,
  periods,
  proteinFoods,
  foodsFailed,
  excludedCount,
  mealTimes,
  mealTimesError,
  dayStart,
  meId,
  otherName,
  onSharingChange,
  onProfileSaved,
  onPeriodsChange,
}: ProfileContentProps) {
  const today = todayISO()
  const now = new Date()
  const progressVisible = canSeeProgress(member, meId)
  const status = targetFor(profile, measurements, now, activity, periods)
  // Cambia al aceptar la oferta, para que el formulario vuelva a partir de lo guardado.
  const [formVersion, setFormVersion] = useState(0)
  const formRef = useRef<ProfileFormHandle>(null)
  const stagesRef = useRef<HTMLDivElement>(null)
  const savedMode = profile?.targetMode ?? 'manual'
  // La corrección recién quitada, mientras se puede deshacer.
  const [removed, setRemoved] = useState<{ userId: string; kcal: number; acceptedOn: string | null } | null>(null)
  const [undoError, setUndoError] = useState<string | null>(null)
  const noticeRef = useRef<HTMLDivElement>(null)
  const undoable = removed?.userId === member.userId ? removed : null
  useEffect(() => {
    if (undoable) noticeRef.current?.focus({ preventScroll: true })
  }, [undoable])

  async function undoRemove() {
    if (!undoable || !profile) return
    setRemoved(null)
    const result = await restoreKcalCorrection(membership.householdId, undoable.userId, undoable.kcal, undoable.acceptedOn)
    if (result.error) setUndoError(result.error.message)
    else onProfileSaved({ ...profile, ...result.data })
  }
  // Un solo aviso de salida para los dos formularios: el router no admite dos.
  const unsaved = useRef({ profile: false, period: false })
  const onProfileDirty = useCallback((dirty: boolean) => {
    unsaved.current.profile = dirty
  }, [])
  const onPeriodDirty = useCallback((dirty: boolean) => {
    unsaved.current.period = dirty
  }, [])
  const hasUnsaved = useCallback(() => unsaved.current.profile || unsaved.current.period, [])
  // El objetivo de un borrador, sin etapas; al cambiar de modo la corrección 43E se reinicia.
  const statusFor = (draft: Profile) =>
    targetFor(
      { ...draft, kcalCorrection: (draft.targetMode ?? 'manual') === savedMode ? (profile?.kcalCorrection ?? 0) : 0 },
      measurements,
      now,
      activity,
    )
  // El objetivo de hoy de un borrador, con la etapa puesta.
  const statusTodayFor = (draft: Profile) =>
    targetFor(
      { ...draft, kcalCorrection: (draft.targetMode ?? 'manual') === savedMode ? (profile?.kcalCorrection ?? 0) : 0 },
      measurements,
      now,
      activity,
      periods,
    )
  // Con perfil en Manual y sin etapa se compara con lo que daría el Recomendado (sin corrección: aplicarlo la quita).
  const recommended =
    profile && status.status === 'ready' ? targetFor({ ...profile, targetMode: 'recommended', kcalCorrection: 0 }, measurements, now, activity) : null
  const offered =
    canEdit &&
    profile &&
    savedMode === 'manual' &&
    status.status === 'ready' &&
    !status.period &&
    recommended?.status === 'ready' &&
    shouldOfferRecommended(status.target.kcal, recommended.target.kcal, profile.targetOfferKcal)

  async function handleProfileSubmit(next: Profile): Promise<string | null> {
    const reset = profile !== null && (next.targetMode ?? 'manual') !== savedMode
    const { data, error } = await saveProfile(membership.householdId, next, today, reset)
    if (error) return error.message
    // Con el perfil cambiado ya no se deshace lo quitado antes.
    setRemoved(null)
    // El formulario no toca la corrección de kcal (fase 43 E) salvo al cambiar de modo.
    onProfileSaved({
      ...data,
      kcalCorrection: reset ? 0 : (profile?.kcalCorrection ?? 0),
      kcalCorrectionOn: reset ? null : (profile?.kcalCorrectionOn ?? null),
      kcalProposalOn: profile?.kcalProposalOn ?? null,
    })
    return null
  }

  async function handleMealTimesSubmit(next: MealTimes): Promise<string | null> {
    const { error } = await saveMealTimes(membership.householdId, member.userId, next)
    return error ? error.message : null
  }

  async function handleDayStartSubmit(next: string): Promise<string | null> {
    const { error } = await saveDayCutoff(membership.householdId, member.userId, next)
    // La copia del móvil solo vale para quien lo tiene.
    if (!error && member.userId === meId) rememberDayCutoff(member.userId, next)
    return error ? error.message : null
  }

  const correction =
    profile && (profile.kcalCorrection ?? 0) !== 0 ? (
      <KcalCorrectionCard
        householdId={membership.householdId}
        profile={profile}
        today={today}
        canEdit={canEdit}
        showWhy={progressVisible}
        onChange={(changes) => onProfileSaved({ ...profile, ...changes })}
        onRemoved={(last) => {
          setUndoError(null)
          setRemoved({ userId: member.userId, ...last })
        }}
      />
    ) : null

  const activeStage = status.status === 'ready' && status.period ? status.period : null
  // Lo que daría el perfil sin la etapa: a lo que se vuelve cuando acabe.
  const withoutStage = activeStage ? targetFor(profile, measurements, now, activity) : null
  const formProps = {
    statusFor,
    correctionKcal: profile?.kcalCorrection ?? 0,
    userId: member.userId,
    profile,
    onSubmit: handleProfileSubmit,
    proteinFoods,
    foodsFailed,
    healthLink:
      member.userId === meId ? (
        <Link to={ROUTES.health} state={backFrom(profilePath(meId), 'Perfil')} className={TEXT_LINK}>
          Conectar Health Connect
        </Link>
      ) : undefined,
  }

  function seeStage() {
    const heading = stagesRef.current?.querySelector('h2')
    heading?.focus({ preventScroll: true })
    heading?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <>
      {member.userId !== meId && canEdit && (
        <p role="note" className="pb-3 text-body text-muted-foreground [overflow-wrap:anywhere]">
          Estás viendo y editando lo de {member.displayName}.
        </p>
      )}
      <Section title="Objetivo diario" first>
        {status.status === 'ready' && profile ? (
          <TargetBreakdown
            key={member.userId}
            target={status.target}
            measuredOn={status.measuredOn}
            bodyFatOn={status.bodyFatOn}
            activityLevel={profile.activityLevel}
            goalAdjustmentPct={status.adjustmentPct}
            periodName={status.period?.name}
            proteinGPerKg={status.proteinGPerKg}
            fatGPerKg={status.fatGPerKg}
            periodSetsProtein={status.period?.proteinGPerKg != null}
            periodSetsFat={status.period?.fatGPerKg != null}
            kcalCorrection={status.kcalCorrection}
            mode={status.mode}
            recommendation={status.recommendation}
            periodEndsOn={status.period?.endsOn}
            comparisonKcal={withoutStage?.status === 'ready' ? withoutStage.target.kcal : undefined}
            action={
              canEdit && (
                <Button type="button" variant="outline" className="min-h-11" onClick={() => formRef.current?.openGoal()}>
                  <SlidersHorizontal strokeWidth={1.9} aria-hidden />
                  Cambiar objetivo
                </Button>
              )
            }
            measurePath={progressVisible ? progressPath(member.userId) : undefined}
            showSteps={progressVisible}
            ownProfile={member.userId === meId}
            correction={correction}
            offer={
              offered && recommended?.status === 'ready' ? (
                <TargetOffer
                  householdId={membership.householdId}
                  userId={member.userId}
                  current={status.target}
                  recommended={recommended.target}
                  onChange={(changes) => {
                    setRemoved(null)
                    onProfileSaved({ ...profile, ...changes })
                    if (changes.targetMode) setFormVersion((version) => version + 1)
                  }}
                />
              ) : undefined
            }
          />
        ) : canEdit && (progressVisible || !profile) ? (
          <FirstSteps
            key={member.userId}
            profileForm={profile ? null : <ProfileForm {...formProps} title="Paso 1 de 2: tus datos" />}
            weightPath={member.userId === meId ? weighPath(meId) : progressPath(member.userId)}
            correction={correction}
          />
        ) : (
          <Card>
            <p className="text-body text-muted-foreground">
              {status.status === 'missingProfile'
                ? 'Falta el perfil: rellénalo para calcular el objetivo.'
                : progressVisible
                  ? 'Añade una medida para calcular el objetivo.'
                  : `Falta una medida para calcular el objetivo: solo ${member.displayName} puede añadirla.`}
            </p>
            {correction}
          </Card>
        )}
      </Section>

      {(profile || !canEdit) && (
        <Section title="Perfil">
          {canEdit ? (
            <ProfileForm
              key={formVersion}
              ref={formRef}
              {...formProps}
              stage={
                activeStage && status.status === 'ready'
                  ? {
                      endsOn: activeStage.endsOn,
                      setsProtein: activeStage.proteinGPerKg !== null,
                      setsFat: activeStage.fatGPerKg !== null,
                      current: status.target,
                      statusFor: statusTodayFor,
                    }
                  : null
              }
              onSeeStage={seeStage}
              onDirtyChange={onProfileDirty}
            />
          ) : (
            <>
              <ProfileReadOnly profile={profile} proteinFoods={proteinFoods} />
              <p className="pt-3 text-body text-muted-foreground">Solo {member.displayName} puede cambiar sus datos.</p>
            </>
          )}
        </Section>
      )}

      <Card className="mt-3 py-1">
        <Link
          to={exclusionsPath(member.userId)}
          className="flex min-h-12 items-center gap-3 rounded-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          <UtensilsCrossed className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-body font-[650]">{member.userId === meId ? 'Lo que no como' : 'Lo que no come'}</span>
          {excludedCount !== null && (
            <span className="text-body whitespace-nowrap text-muted-foreground tabular-nums">{exclusionCountText(excludedCount)}</span>
          )}
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
        </Link>
      </Card>

      {/* Sin objetivo aún no hay nada que cambiar por fechas. */}
      {(status.status === 'ready' || periods.length > 0) && (
        <div ref={stagesRef}>
        <PeriodsSection
          householdId={membership.householdId}
          userId={member.userId}
          canEdit={canEdit}
          periods={periods}
          profile={profile}
          measurements={measurements}
          activity={activity}
          onChange={onPeriodsChange}
          onDirtyChange={onPeriodDirty}
        />
        </div>
      )}

      {canEdit && (
        <Section title="Horario">
          <MealTimesForm
            initial={mealTimes}
            loadError={mealTimesError}
            onSubmit={handleMealTimesSubmit}
            initialDayStart={dayStart}
            onDayStartSubmit={handleDayStartSubmit}
          />
        </Section>
      )}

      {member.userId === meId && otherName && (
        <ProgressSharing householdId={membership.householdId} shares={member.sharesProgress !== false} onChange={onSharingChange} />
      )}

      {/* El acceso lo da cada persona a lo suyo: ni el admin lo ve en el perfil de otra. */}
      {member.userId === meId && <ReaderSection userId={meId} otherName={otherName} measurements={measurements} />}

      <FloatingNotice
        ref={noticeRef}
        message={undoable ? `Corrección de ${formatSigned(undoable.kcal, 0)} kcal quitada.` : null}
        onDismiss={() => setRemoved(null)}
        onUndo={undoable ? () => void undoRemove() : undefined}
      >
        {undoError && (
          <p role="alert" className="rounded-card bg-card p-3 text-body text-destructive shadow-flotante">
            {undoError}
          </p>
        )}
      </FloatingNotice>

      <LeaveGuard when={hasUnsaved} question="¿Salir sin guardar los cambios?" />
    </>
  )
}

export function ProfilePage() {
  const auth = useAuth()
  const { userId = '' } = useParams()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const back = useBackTarget({ to: ROUTES.more, label: 'Más' })
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    Promise.all([
      fetchMembers(householdId),
      fetchProfiles(householdId),
      fetchMeasurements(householdId, userId),
      fetchFoods(householdId),
      fetchMealTimes(householdId, userId),
      fetchDailyActivity(householdId, addDays(todayISO(), -ACTIVITY_LOAD_DAYS)),
      fetchTargetPeriods(householdId),
      fetchDayCutoff(householdId, userId),
      fetchFoodExclusions(householdId),
    ]).then(
      ([members, profiles, measurements, foods, mealTimes, activity, periods, dayStart, exclusions]) => {
        if (ignore) return
        if (!members.data || !profiles.data || !measurements.data) {
          setState({ status: 'failed' })
          return
        }
        const profile = profiles.data.find((item) => item.userId === userId) ?? null
        const savedFoodId = profile?.shakeFoodId ?? null
        setState({
          status: 'ready',
          members: members.data,
          profile,
          measurements: measurements.data,
          // null = no cargó: el objetivo usa el nivel y lo dice.
          activity: activity.data,
          // Sin etapas (no cargan o no hay) vale el perfil.
          periods: (periods.data ?? []).filter((period) => period.userId === userId),
          // Si los alimentos no cargan, el formulario sigue con la lista vacía y lo avisa.
          proteinFoods: proteinFoodsOf(foods.data ?? [], savedFoodId),
          foodsFailed: !foods.data,
          excludedCount: exclusions.data ? exclusions.data.filter((item) => item.userId === userId).length : null,
          // Si el horario no carga, el formulario parte de las horas por defecto y lo avisa.
          mealTimes: mealTimes.data ?? DEFAULT_MEAL_TIMES,
          mealTimesError: mealTimes.error?.message ?? null,
          dayStart: dayStart.data ?? defaultDayCutoff(),
        })
      },
    )
    return () => {
      ignore = true
    }
  }, [householdId, userId, attempt])

  if (auth.status !== 'signedIn' || !auth.membership) return null
  const { membership } = auth

  const member = state.status === 'ready' ? state.members.find((item) => item.userId === userId) : undefined
  if (state.status === 'ready' && !member) return <Navigate to={ROUTES.more} replace />

  // La misma regla que private.can_edit_person en la base de datos.
  const canEdit = membership.role === 'admin' || userId === auth.session.user.id

  return (
    <>
      <PageHeader
        title={member?.displayName ?? 'Perfil'}
        person={member ? (member.color === 'p2' ? 2 : 1) : undefined}
        action={
          <div className="flex shrink-0 gap-2">
            {(!member || canSeeProgress(member, auth.session.user.id)) && (
              <Button asChild variant="outline" className="min-h-11">
                <Link to={progressPath(userId)} state={backFrom(profilePath(userId), 'Perfil')}>
                  <ChartLine strokeWidth={1.9} aria-hidden />
                  Progreso
                </Link>
              </Button>
            )}
            <Button asChild variant="outline" size="icon">
              <Link to={back.to} aria-label={`Volver a ${back.label}`}>
                <ArrowLeft strokeWidth={1.9} aria-hidden />
              </Link>
            </Button>
          </div>
        }
      />
      {state.status === 'loading' && <ProfileSkeleton />}
      {state.status === 'failed' && (
        <PlanLoadError
          message="No hemos podido cargar el perfil. Vuelve a intentarlo en un momento."
          onRetry={() => {
            setState({ status: 'loading' })
            setAttempt((current) => current + 1)
          }}
        />
      )}
      {state.status === 'ready' && member && (
        <ProfileContent
          membership={membership}
          member={member}
          canEdit={canEdit}
          profile={state.profile}
          measurements={state.measurements}
          activity={state.activity}
          periods={state.periods}
          proteinFoods={state.proteinFoods}
          foodsFailed={state.foodsFailed}
          excludedCount={state.excludedCount}
          mealTimes={state.mealTimes}
          mealTimesError={state.mealTimesError}
          dayStart={state.dayStart}
          meId={auth.session.user.id}
          otherName={state.members.find((item) => item.userId !== auth.session.user.id)?.displayName ?? null}
          onSharingChange={(sharesProgress) =>
            setState((current) =>
              current.status === 'ready'
                ? { ...current, members: current.members.map((item) => (item.userId === userId ? { ...item, sharesProgress } : item)) }
                : current,
            )
          }
          onProfileSaved={(profile) => setState((current) => (current.status === 'ready' ? { ...current, profile } : current))}
          onPeriodsChange={(update) =>
            setState((current) => (current.status === 'ready' ? { ...current, periods: update(current.periods) } : current))
          }
        />
      )}
    </>
  )
}

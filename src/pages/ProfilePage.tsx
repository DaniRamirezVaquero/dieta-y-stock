import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { PageHeader } from '@/components/PageHeader'
import { TargetBreakdown } from '@/components/TargetSummary'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { addDays, todayISO } from '@/lib/dates'
import { fetchFoods } from '@/lib/foods'
import { fetchMembers, type Member, type Membership } from '@/lib/household'
import {
  deleteMeasurement,
  fetchMealTimes,
  fetchMeasurements,
  fetchProfiles,
  saveMealTimes,
  saveMeasurement,
  saveProfile,
  type Measurement,
  type MeasurementDraft,
  type Profile,
} from '@/lib/profiles'
import { DEFAULT_MEAL_TIMES, type MealTimes } from '@/lib/mealSchedule'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity, type DailyActivity } from '@/lib/activity'
import { targetFor } from '@/lib/targets'
import { MealTimesForm } from '@/pages/profile/MealTimesForm'
import { MeasurementForm } from '@/pages/profile/MeasurementForm'
import { MeasurementList } from '@/pages/profile/MeasurementList'
import { proteinFoodsOf, type ProteinFood } from '@/pages/profile/mealSettings'
import { ProfileForm, ProfileReadOnly } from '@/pages/profile/ProfileForm'
import { PeriodsSection } from '@/pages/profile/PeriodsSection'
import { ProteinWeekCard } from '@/pages/profile/ProteinWeekCard'
import { fetchTargetPeriods, type TargetPeriod } from '@/lib/targetPeriods'
import { ROUTES } from '@/routes/paths'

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
      mealTimes: MealTimes
      mealTimesError: string | null
    }

const byDateDesc = (a: Measurement, b: Measurement): number => b.measuredOn.localeCompare(a.measuredOn)

// Sustituye o añade una medida sin mutar la lista.
const upsertMeasurement = (list: Measurement[], saved: Measurement): Measurement[] =>
  [...list.filter((item) => item.id !== saved.id), saved].sort(byDateDesc)

type EditorState = { mode: 'closed' } | { mode: 'new' } | { mode: 'edit'; measurement: Measurement }

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <div className="flex items-center justify-between gap-2 pt-[18px] pb-2">
        <h2 className="text-section">{title}</h2>
        {action}
      </div>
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
  mealTimes: MealTimes
  mealTimesError: string | null
  onProfileSaved: (profile: Profile) => void
  onPeriodsChange: (update: (current: TargetPeriod[]) => TargetPeriod[]) => void
  // Recibe una función para no depender de la lista capturada al render (guardados casi simultáneos).
  onMeasurementsChange: (update: (current: Measurement[]) => Measurement[]) => void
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
  mealTimes,
  mealTimesError,
  onProfileSaved,
  onPeriodsChange,
  onMeasurementsChange,
}: ProfileContentProps) {
  const [editor, setEditor] = useState<EditorState>({ mode: 'closed' })
  const today = todayISO()
  const status = targetFor(profile, measurements, new Date(), activity, periods)

  async function handleProfileSubmit(next: Profile): Promise<string | null> {
    const { data, error } = await saveProfile(membership.householdId, next, today)
    if (error) return error.message
    onProfileSaved(data)
    return null
  }

  async function handleMealTimesSubmit(next: MealTimes): Promise<string | null> {
    const { error } = await saveMealTimes(membership.householdId, member.userId, next)
    return error ? error.message : null
  }

  async function handleMeasurementSubmit(draft: MeasurementDraft, id?: string): Promise<string | null> {
    const { data, error } = await saveMeasurement(membership.householdId, member.userId, draft, today, id)
    if (error) return error.message
    onMeasurementsChange((current) => upsertMeasurement(current, data))
    setEditor({ mode: 'closed' })
    return null
  }

  async function handleMeasurementDelete(id: string): Promise<string | null> {
    const { error } = await deleteMeasurement(id)
    if (error) return error.message
    onMeasurementsChange((current) => current.filter((item) => item.id !== id))
    setEditor({ mode: 'closed' })
    return null
  }

  return (
    <>
      <Section title="Objetivo diario">
        {status.status === 'ready' && profile ? (
          <TargetBreakdown
            target={status.target}
            measuredOn={status.measuredOn}
            bodyFatOn={status.bodyFatOn}
            activityLevel={profile.activityLevel}
            goalAdjustmentPct={status.period?.goalAdjustmentPct ?? profile.goalAdjustmentPct}
            periodName={status.period?.name}
          />
        ) : (
          <Card>
            <p className="text-body text-muted-foreground">
              {status.status === 'missingProfile'
                ? 'Falta el perfil: rellénalo para calcular el objetivo.'
                : 'Añade una medida para calcular el objetivo.'}
            </p>
          </Card>
        )}
      </Section>

      {status.status === 'ready' && profile && (
        <div className="pt-[18px]">
          <ProteinWeekCard householdId={membership.householdId} profile={profile} target={status.target} />
        </div>
      )}

      <PeriodsSection
        householdId={membership.householdId}
        userId={member.userId}
        canEdit={canEdit}
        periods={periods}
        profile={profile}
        measurements={measurements}
        activity={activity}
        onChange={onPeriodsChange}
      />

      <Section title="Perfil">
        {canEdit ? (
          <ProfileForm
            userId={member.userId}
            profile={profile}
            onSubmit={handleProfileSubmit}
            proteinFoods={proteinFoods}
            foodsFailed={foodsFailed}
          />
        ) : (
          <ProfileReadOnly profile={profile} />
        )}
      </Section>

      {canEdit && (
        <Section title="Horario">
          <MealTimesForm initial={mealTimes} loadError={mealTimesError} onSubmit={handleMealTimesSubmit} />
        </Section>
      )}

      <Section
        title="Medidas"
        action={
          canEdit && editor.mode === 'closed' ? (
            <Button type="button" variant="outline" onClick={() => setEditor({ mode: 'new' })}>
              + Nueva medida
            </Button>
          ) : undefined
        }
      >
        {canEdit && editor.mode !== 'closed' && (
          <MeasurementForm
            key={editor.mode === 'edit' ? editor.measurement.id : 'new'}
            initial={editor.mode === 'edit' ? editor.measurement : null}
            defaultSource={measurements[0]?.source ?? 'manual'}
            today={today}
            onSubmit={(draft) => handleMeasurementSubmit(draft, editor.mode === 'edit' ? editor.measurement.id : undefined)}
            onDelete={editor.mode === 'edit' ? () => handleMeasurementDelete(editor.measurement.id) : undefined}
            onCancel={() => setEditor({ mode: 'closed' })}
          />
        )}
        <div className="pt-3">
          <MeasurementList
            measurements={measurements}
            canEdit={canEdit}
            onEdit={(measurement) => setEditor({ mode: 'edit', measurement })}
          />
        </div>
        {!canEdit && (
          <p className="pt-3 text-body text-muted-foreground">Solo {member.displayName} puede cambiar sus datos.</p>
        )}
      </Section>
    </>
  )
}

export function ProfilePage() {
  const auth = useAuth()
  const { userId = '' } = useParams()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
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
    ]).then(
      ([members, profiles, measurements, foods, mealTimes, activity, periods]) => {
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
          // Si el horario no carga, el formulario parte de las horas por defecto y lo avisa.
          mealTimes: mealTimes.data ?? DEFAULT_MEAL_TIMES,
          mealTimesError: mealTimes.error?.message ?? null,
        })
      },
    )
    return () => {
      ignore = true
    }
  }, [householdId, userId])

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
          <Button asChild variant="outline" size="icon">
            <Link to={ROUTES.more} aria-label="Volver a Más">
              <ArrowLeft strokeWidth={1.9} aria-hidden />
            </Link>
          </Button>
        }
      />
      {state.status === 'failed' && (
        <p role="alert" className="text-body text-destructive">
          No hemos podido cargar el perfil. Vuelve a intentarlo en un momento.
        </p>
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
          mealTimes={state.mealTimes}
          mealTimesError={state.mealTimesError}
          onProfileSaved={(profile) => setState((current) => (current.status === 'ready' ? { ...current, profile } : current))}
          onPeriodsChange={(update) =>
            setState((current) => (current.status === 'ready' ? { ...current, periods: update(current.periods) } : current))
          }
          onMeasurementsChange={(update) =>
            setState((current) => (current.status === 'ready' ? { ...current, measurements: update(current.measurements) } : current))
          }
        />
      )}
    </>
  )
}

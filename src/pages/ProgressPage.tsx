import { Pencil, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Navigate, useSearchParams, useLocation } from 'react-router'
import { useBackTarget } from '@/components/useBackTarget'
import { BackLink } from '@/components/BackLink'
import { useAuth } from '@/auth/useAuth'
import { ProgressSkeleton, ReviewCardSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { todayISO } from '@/lib/dates'
import { canSeeProgress } from '@/lib/household'
import { measureGroups, type ChartPeriod } from '@/lib/measureStats'
import { buildProgressView } from '@/lib/progressView'
import { reviewCardView } from '@/lib/reviewCard'
import { loadReviewDraft } from '@/lib/reviewDraft'
import { hasWeighInOn, syncHealthForWeigh } from '@/lib/weighReminder'
import { PERSON_PARAM, progressBalancePath, progressPath, reviewPath, ROUTES, TAB_PARAM, WEIGH_PARAM, type ProgressView } from '@/routes/paths'
import { FoodTab } from '@/pages/progress/FoodTab'
import { MeasureCards } from '@/pages/progress/MeasureCards'
import { MeasurementsHistory } from '@/pages/progress/MeasurementsHistory'
import { PhotosFold } from '@/pages/progress/PhotosFold'
import { QuickWeight } from '@/pages/progress/QuickWeight'
import { ReviewCard } from '@/pages/progress/ReviewCard'
import { usePhotos } from '@/pages/progress/usePhotos'
import { useProgressData, type ProgressData } from '@/pages/progress/useProgressData'
import { useReviewedOn } from '@/pages/progress/useReviewedOn'
import { KcalProposalCard } from '@/pages/progress/KcalProposalCard'
import { VerdictCard } from '@/pages/progress/VerdictCard'
import { WeightChart } from '@/pages/progress/WeightChart'
import { PlanLoadError } from '@/pages/plan/PlanLoadError'

type ScreenProps = {
  householdId: string
  userId: string
  meId: string
  isAdmin: boolean
  onPerson: (userId: string) => void
  view: ProgressView
  onView: (view: ProgressView) => void
  // Fase 43 D: se abrió desde el aviso de pesarse: tras sincronizar Health Connect, si no hay peso de hoy se abre «Apuntar peso de hoy».
  openWeigh?: boolean
}

// Qué plegable está abierto: son exclusivos («Fotos» e «Historial de medidas»).
type Panel = 'photos' | 'history' | null

function ProgressContent({ data, ...props }: ScreenProps & { data: ProgressData; changeMeasurements: (update: (current: ProgressData['measurements']) => ProgressData['measurements']) => void }) {
  const back = useBackTarget({ to: ROUTES.more, label: 'Más' })
  const { householdId, userId, meId, isAdmin, onPerson, changeMeasurements, view: tab, onView } = props
  const { members, measurements, activity, periods } = data
  // El perfil cambia aquí al aceptar o aparcar una propuesta de kcal (fase 43 E).
  const [profile, setProfile] = useState(data.profile)
  const [period, setPeriod] = useState<ChartPeriod>('4w')
  const [panel, setPanel] = useState<Panel>(null)
  const [proposalReady, setProposalReady] = useState(false)
  const [quick, setQuick] = useState(() => props.openWeigh === true && (isAdmin || userId === meId) && !hasWeighInOn(measurements, todayISO()))
  const [nextReviewOn, setNextReviewOn] = useState<string | null>(profile?.nextReviewOn ?? null)
  // Las fotos son privadas: solo las de quien mira (ni el admin ve las de la pareja).
  const ownPhotos = userId === meId
  const { state: photoState } = usePhotos(householdId, userId, ownPhotos)
  const today = todayISO()
  const reviewedOn = useReviewedOn(householdId, userId, ownPhotos)
  const [draft] = useState(() => (ownPhotos ? loadReviewDraft(userId, todayISO()) : null))
  const member = members.find((item) => item.userId === userId)
  const progress = useMemo(() => buildProgressView(profile, measurements, activity, periods, today, new Date(`${today}T12:00:00`), userId === meId), [profile, measurements, activity, periods, today, userId, meId])
  const groups = useMemo(() => measureGroups(measurements, profile?.goal ?? null), [measurements, profile])
  if (!member) return <Navigate to={ROUTES.more} replace />
  // #339: quien no comparte su progreso no se ve ni con el enlace directo.
  if (!canSeeProgress(member, meId)) return <Navigate to={progressPath()} replace />
  const visible = members.filter((item) => canSeeProgress(item, meId))
  // La misma regla que private.can_edit_person en la base de datos.
  const canEdit = isAdmin || userId === meId
  const person = member.color === 'p2' ? 2 : 1
  const todayEntry = measurements.find((item) => item.measuredOn === today)
  // Sin perfil no hay fecha que guardar: la propia persona solo ve «Cómo ha ido».
  const showMeasures = canEdit && profile !== null
  const loadingReview = reviewedOn === null || photoState.status === 'loading'
  const review =
    loadingReview || (!ownPhotos && !showMeasures)
      ? null
      : reviewCardView({
          today,
          nextReviewOn,
          own: ownPhotos,
          measurements,
          photos: photoState.status === 'ready' ? photoState.photos : [],
          reviewedOn,
          draft,
          proposal: proposalReady,
        })

  return (
    <>
      <BackLink to={back.to} label={back.label} />
      <PageHeader
        title="Progreso"
        person={person}
      />
      <div className="flex flex-col gap-3">
        {visible.length > 1 && (
          <Segmented
            label="Persona"
            options={visible.map((item) => ({ value: item.userId, label: item.displayName }))}
            value={userId}
            onChange={onPerson}
          />
        )}
        <Segmented
          label="Ver"
          options={[
            { value: 'peso', label: 'Peso' },
            { value: 'comida', label: 'Comida' },
          ]}
          value={tab}
          onChange={onView}
        />
        {tab === 'comida' ? (
          <FoodTab householdId={householdId} userId={userId} name={member.displayName} own={userId === meId} person={person} today={today} activity={activity} shakeFoodId={profile?.shakeFoodId ?? null} />
        ) : (
          <>
          <VerdictCard verdict={progress.verdict} rate={progress.rate} />
          {loadingReview && (ownPhotos || showMeasures) && <ReviewCardSkeleton />}
          {review && (
            <ReviewCard
              view={review}
              householdId={householdId}
              userId={userId}
              today={today}
              nextReviewOn={nextReviewOn}
              canEditDate={showMeasures}
              showMeasures={showMeasures}
              measuresTo={ownPhotos ? reviewPath(userId) : null}
              balanceTo={progressBalancePath()}
              onChange={setNextReviewOn}
            />
          )}
          <KcalProposalCard
            householdId={householdId}
            userId={userId}
            profile={profile}
            measurements={measurements}
            periods={periods}
            activity={activity}
            today={today}
            recomposition={progress.verdict.kind === 'recomposition'}
            canEdit={canEdit}
            own={userId === meId}
            onReady={setProposalReady}
            onProfileChange={(changes) => setProfile((current) => (current ? { ...current, ...changes } : current))}
          />
          <Card>
            <WeightChart
              series={progress.series}
              today={today}
              person={person}
              name={member.displayName}
              period={period}
              onPeriodChange={setPeriod}
              showTrend={progress.rate.status === 'ok'}
              female={profile?.sex === 'female'}
            />
          </Card>
          {canEdit &&
            (quick ? (
              <QuickWeight
                key={todayEntry?.id ?? 'new'}
                householdId={householdId}
                userId={userId}
                today={today}
                existing={todayEntry}
                history={measurements}
                onSaved={(saved) => {
                  changeMeasurements((current) => [...current.filter((item) => item.id !== saved.id), saved])
                  setQuick(false)
                }}
                onCancel={() => setQuick(false)}
              />
            ) : (
              // Con un peso ya apuntado hoy, el botón lo dice y deja de ser la acción principal.
              <Button type="button" variant={todayEntry || review?.quiet ? 'outline' : 'default'} className="min-h-11" onClick={() => setQuick(true)}>
                {todayEntry ? <Pencil aria-hidden /> : <Plus aria-hidden />}
                {todayEntry ? 'Corregir peso de hoy' : 'Apuntar peso de hoy'}
              </Button>
            ))}
          <h2 className="pt-[18px] text-section">Medidas</h2>
          {groups.length === 0 ? (
            <Card>
              <p className="text-body text-muted-foreground">
                {userId === meId ? 'Aún no hay medidas. Apunta tu peso de hoy o añade la de tu última sesión.' : 'Aún no hay medidas. Se apuntan con el peso de hoy o añadiendo la de la última sesión.'}
              </p>
            </Card>
          ) : (
            <MeasureCards
              groups={groups}
              today={today}
              userId={userId}
              emptyGirth={<p className="text-body text-muted-foreground">Aún no hay perímetros. Se apuntan en la revisión o al añadir una medida en el historial.</p>}
            />
          )}
          {ownPhotos && (
            <PhotosFold state={photoState} today={today} open={panel === 'photos'} onToggle={() => setPanel((current) => (current === 'photos' ? null : 'photos'))} />
          )}
          <MeasurementsHistory
            householdId={householdId}
            userId={userId}
            displayName={member.displayName}
            today={today}
            canEdit={canEdit}
            measurements={measurements}
            open={panel === 'history'}
            onToggle={() => setPanel((current) => (current === 'history' ? null : 'history'))}
            onChange={changeMeasurements}
          />
          </>
        )}
      </div>
    </>
  )
}

// «Peso» es la vista por defecto y no se escribe en la dirección.
const withView = (params: Record<string, string>, view: ProgressView): Record<string, string> =>
  view === 'comida' ? { ...params, [TAB_PARAM]: view } : params

// Fase 43 D: al abrir el aviso de pesarse (`?pesar=1`, solo en la propia pantalla) se sincroniza Health Connect antes de cargar
// «Progreso»; luego, si no hay peso de hoy, se abre «Apuntar peso de hoy». Devuelve si hay que esperar y si hay que abrirlo.
function useWeighIntent(requested: boolean, householdId: string | undefined, userId: string, today: string) {
  const [doneFor, setDoneFor] = useState<string | null>(null)
  const pending = requested && doneFor !== userId
  useEffect(() => {
    if (!pending || !householdId) return
    let active = true
    void syncHealthForWeigh(householdId, userId, today).finally(() => {
      if (active) setDoneFor(userId)
    })
    return () => {
      active = false
    }
  }, [pending, householdId, userId, today])
  return { waiting: pending, openWeigh: requested && !pending }
}

export function ProgressPage() {
  const back = useBackTarget({ to: ROUTES.more, label: 'Más' })
  const auth = useAuth()
  const [params, setParams] = useSearchParams()
  // Cambiar de persona o de pestaña no olvida a dónde volver.
  const { state: backState } = useLocation()
  const meId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const userId = params.get(PERSON_PARAM) ?? meId
  const view: ProgressView = params.get(TAB_PARAM) === 'comida' ? 'comida' : 'peso'
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const requested = params.get(WEIGH_PARAM) === '1' && userId === meId && view === 'peso'
  const { waiting, openWeigh } = useWeighIntent(requested, householdId, userId, todayISO())
  if (auth.status !== 'signedIn' || !auth.membership) return null
  if (waiting) {
    return (
      <>
        <BackLink to={back.to} label={back.label} />
        <PageHeader title="Progreso" />
        <ProgressSkeleton />
      </>
    )
  }
  return (
    <ProgressScreen
      key={userId}
      householdId={auth.membership.householdId}
      userId={userId}
      meId={meId}
      isAdmin={auth.membership.role === 'admin'}
      onPerson={(next) => setParams(withView({ [PERSON_PARAM]: next }, view), { replace: true, state: backState })}
      view={view}
      onView={(next) => setParams(withView({ [PERSON_PARAM]: userId }, next), { replace: true, state: backState })}
      openWeigh={openWeigh}
    />
  )
}

function ProgressScreen(props: ScreenProps) {
  const back = useBackTarget({ to: ROUTES.more, label: 'Más' })
  const { state, changeMeasurements, retry } = useProgressData(props.householdId, props.userId)
  return (
    <>
      {state.status === 'loading' && (
        <>
          <BackLink to={back.to} label={back.label} />
          <PageHeader title="Progreso" />
          <ProgressSkeleton />
        </>
      )}
      {state.status === 'failed' && (
        <>
          <BackLink to={back.to} label={back.label} />
          <PageHeader title="Progreso" />
          <PlanLoadError message="No hemos podido cargar el progreso. Vuelve a intentarlo en un momento." onRetry={retry} />
        </>
      )}
      {state.status === 'ready' && <ProgressContent {...props} data={state} changeMeasurements={changeMeasurements} />}
    </>
  )
}

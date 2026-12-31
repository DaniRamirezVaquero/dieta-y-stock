import { ArrowLeft, Camera, Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { Field } from '@/components/Field'
import { ReviewSkeleton } from '@/components/screenSkeletons'
import { LeaveGuard } from '@/components/LeaveGuard'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDayInline, todayISO } from '@/lib/dates'
import { parseDecimal } from '@/lib/decimal'
import { GIRTH_FIELDS, type GirthKey } from '@/lib/girths'
import { formatNumber } from '@/lib/nutrition'
import { compressImage } from '@/lib/imageCompress'
import { saveMeasurement, saveNextReview, validateMeasurement, WEIGHT_KG, type Measurement, type Profile } from '@/lib/profiles'
import { POSE_INLINE, POSE_LABEL, POSES, type Pose } from '@/lib/progressPhotos'
import { linkDayPhotos, savePhoto } from '@/lib/progressPhotosData'
import { useJumpConfirm } from '@/lib/useJumpConfirm'
import { clearReviewDraft, loadReviewDraft, saveReviewDraft, type ReviewStep as Step, type TanitaKey } from '@/lib/reviewDraft'
import {
  buildReviewDraft,
  defaultNextReview,
  emptyReviewChoice,
  lastDevice,
  type GirthsInput,
  type ReviewDevice,
  type TanitaInput,
} from '@/lib/review'
import { PERSON_PARAM, progressBalancePath, progressPath } from '@/routes/paths'
import { cn } from '@/lib/utils'
import { VisitCheckbox } from '@/pages/profile/VisitCheckbox'
import { Silhouette } from './Silhouette'
import { useProgressData } from './useProgressData'
import { useReviewedOn } from './useReviewedOn'

const STEP_INDEX: Record<Step, number> = { tanita: 1, girths: 2, photos: 3, done: 3 }
const STEP_TITLE: Record<Step, string> = { tanita: 'Báscula', girths: 'Perímetros', photos: 'Fotos', done: 'Listo' }

const TANITA_FIELDS: ReadonlyArray<{ key: TanitaKey; label: string }> = [
  { key: 'weight', label: 'Peso (kg)' },
  { key: 'bodyFat', label: '% graso' },
  { key: 'muscle', label: 'Músculo (kg)' },
  { key: 'water', label: 'Agua (%)' },
  { key: 'visceral', label: 'Visceral' },
  { key: 'bone', label: 'Masa ósea (kg)' },
]

const EMPTY_TANITA: Record<TanitaKey, string> = { weight: '', bodyFat: '', muscle: '', water: '', visceral: '', bone: '' }
const PREVIOUS_STEP: Record<Step, Step | null> = { tanita: null, girths: 'tanita', photos: 'girths', done: 'photos' }
const DEVICE_OPTIONS: ReadonlyArray<{ value: ReviewDevice; label: string }> = [
  { value: 'tanita', label: 'Tanita' },
  { value: 'renpho', label: 'RENPHO' },
]
const NOT_A_NUMBER = 'Hay una cifra que no es un número. Usa solo cifras, con coma o punto.'
// Para validar el resto de cifras cuando aún no se ha apuntado el peso: el máximo, así el músculo no «sobra» por inventarlo.
const PROBE_WEIGHT_KG = WEIGHT_KG.max
const HEADER_BUTTON =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-control border border-border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

// «785» → «¿Querías decir 78,5?»: la coma olvidada es el error habitual.
function weightHint(weight: number | null): string {
  if (weight === null || weight < 300) return ''
  return ` ¿Querías decir ${formatNumber(weight / 10, 1)}?`
}

// Vacío → null; texto que no es un número → NaN, para que la validación lo rechace.
const optionalNumber = (text: string): number | null => (text.trim() === '' ? null : (parseDecimal(text) ?? Number.NaN))
const hasNaN = (values: Array<number | null>) => values.some((value) => value !== null && Number.isNaN(value))

type WizardProps = {
  householdId: string
  userId: string
  today: string
  name: string
  profile: Profile | null
  measurements: Measurement[]
  onMeasurement: (saved: Measurement) => void
}

function Steps({ step }: { step: Step }) {
  return (
    <div className="flex gap-1.5" role="img" aria-label={`Paso ${STEP_INDEX[step]} de 3`}>
      {[1, 2, 3].map((index) => (
        <i key={index} className={cn('h-1.5 flex-1 rounded-full', index <= STEP_INDEX[step] ? 'bg-primary' : 'bg-secondary dark:bg-border')} />
      ))}
    </div>
  )
}

function ReviewWizard({ householdId, userId, today, name, profile, measurements, onMeasurement }: WizardProps) {
  const navigate = useNavigate()
  // El borrador de hoy, si se salió a medias. Si la medida que guardó ya no existe, se empieza de ella en blanco.
  const [draft] = useState(() => loadReviewDraft(userId, today))
  const [draftSaved] = useState(() => (draft?.savedId && measurements.some((item) => item.id === draft.savedId) ? draft.savedId : null))
  const [step, setStep] = useState<Step>(draft?.step ?? 'tanita')
  const [tanita, setTanita] = useState<Record<TanitaKey, string>>(() => draft?.tanita ?? { ...EMPTY_TANITA })
  const [girths, setGirths] = useState<Record<GirthKey, string>>(
    () => draft?.girths ?? (Object.fromEntries(GIRTH_FIELDS.map(({ key }) => [key, ''])) as Record<GirthKey, string>),
  )
  const [extraWeight, setExtraWeight] = useState(draft?.extraWeight ?? '')
  const [needsWeight, setNeedsWeight] = useState(draft?.needsWeight ?? false)
  const [savedId, setSavedId] = useState<string | null>(draftSaved)
  const [pose, setPose] = useState<Pose>(() => POSES.find((item) => !draft?.photos.includes(item)) ?? 'front')
  const [photosDone, setPhotosDone] = useState<Pose[]>(draft?.photos ?? [])
  const [nextOn, setNextOn] = useState(draft?.nextOn ?? defaultNextReview(today))
  const reviewedOn = useReviewedOn(householdId, userId, true)
  const finished = useRef(false)
  const measuresSaved = savedId !== null
  const [error, setError] = useState<string | null>(null)
  const confirmJump = useJumpConfirm()
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const todayMeasurement = measurements.find((item) => item.measuredOn === today) ?? null
  // A qué medidas van las fotos: sin medidas de hoy se quedan sin vincular, y la pantalla lo dice.
  const linkedId = savedId ?? todayMeasurement?.id ?? null
  // La medida de hoy tal como estaba al empezar: al volver atrás y borrar una cifra ya guardada, no se conserva.
  const [baseline] = useState(draft && draftSaved ? draft.baseline : todayMeasurement)
  const [visit, setVisit] = useState(draft?.visit ?? baseline?.visit ?? false)
  const [device, setDevice] = useState<ReviewDevice>(() => draft?.device ?? lastDevice(measurements))
  // Algo que merezca guardarse como borrador: salir entonces avisa de que se queda en este móvil.
  const started =
    [...Object.values(tanita), ...Object.values(girths), extraWeight].some((value) => value.trim() !== '') ||
    savedId !== null ||
    photosDone.length > 0 ||
    visit !== (baseline?.visit ?? false)

  useEffect(() => {
    if (finished.current) return
    if (started) saveReviewDraft(userId, today, { step, tanita, girths, extraWeight, needsWeight, visit, device, savedId, baseline, photos: photosDone, nextOn })
    else clearReviewDraft(userId)
  }, [started, userId, today, step, tanita, girths, extraWeight, needsWeight, visit, device, savedId, baseline, photosDone, nextOn])

  // Guarda lo apuntado en los pasos 1 y 2 en una sola medida del día; si no se apuntó nada, no hay medida.
  function tanitaValues(): TanitaInput {
    return {
      weightKg: optionalNumber(tanita.weight),
      bodyFatPct: optionalNumber(tanita.bodyFat),
      muscleMassKg: optionalNumber(tanita.muscle),
      waterPct: optionalNumber(tanita.water),
      visceralFat: optionalNumber(tanita.visceral),
      boneMassKg: optionalNumber(tanita.bone),
    }
  }

  async function commitMeasurements(withGirths: boolean): Promise<boolean> {
    const tanitaInput = tanitaValues()
    const girthInput = Object.fromEntries(GIRTH_FIELDS.map(({ key }) => [key, withGirths ? optionalNumber(girths[key]) : null])) as GirthsInput
    const fallbackWeight = optionalNumber(extraWeight)
    if (hasNaN([...Object.values(tanitaInput), ...Object.values(girthInput), fallbackWeight])) {
      setError(NOT_A_NUMBER)
      return false
    }
    const result = buildReviewDraft(baseline, tanitaInput, girthInput, today, fallbackWeight, visit, device)
    // Todo borrado tras haber guardado: la medida vuelve a como estaba.
    const restore = result.kind === 'nothing' && savedId !== null ? baseline : null
    if (result.kind === 'nothing' && !restore) return true
    if (result.kind === 'needsWeight') {
      // Si solo faltaba el peso para la marca de visita, un segundo «Saltar» sigue sin guardarla.
      const onlyVisit = [...Object.values(tanitaInput), ...Object.values(girthInput)].every((value) => value === null)
      if (!withGirths && onlyVisit && needsWeight) return true
      setNeedsWeight(true)
      setError('Para guardar estas medidas apunta también tu peso de hoy.')
      return false
    }
    const draft = result.kind === 'draft' ? result.draft : (restore as Measurement)
    const valid = validateMeasurement(draft, today)
    if (valid.error) {
      setError(valid.error.message)
      return false
    }
    const jump = confirmJump(draft, measurements, baseline)
    if (jump) {
      setError(jump)
      return false
    }
    const { data, error: failure } = await saveMeasurement(householdId, userId, draft, today, savedId ?? baseline?.id)
    if (failure) {
      setError(failure.message)
      return false
    }
    onMeasurement(data)
    setSavedId(data.id)
    if (photosDone.length > 0) {
      const { error: unlinked } = await linkDayPhotos(householdId, userId, today, data.id)
      if (unlinked) {
        setError(unlinked.message)
        return false
      }
    }
    return true
  }

  async function leaveGirths(skip: boolean) {
    setBusy(true)
    setError(null)
    const ok = await commitMeasurements(!skip)
    setBusy(false)
    if (!ok) return
    setStep('photos')
  }

  function leaveTanita(skip: boolean) {
    setError(null)
    if (skip) {
      setTanita({ ...EMPTY_TANITA })
      // Saltar el paso no marca (ni desmarca) la visita.
      setVisit(baseline?.visit ?? false)
    } else {
      // Cada paso se valida al salir de él: un dedazo se corrige donde se ha escrito.
      const input = tanitaValues()
      const problem = tanitaProblem() ?? confirmJump({ ...input, measuredOn: today, source: device }, measurements, baseline)
      if (problem) {
        setError(problem)
        return
      }
    }
    setStep('girths')
  }

  function tanitaProblem(): string | null {
    const input = tanitaValues()
    if (hasNaN(Object.values(input))) return NOT_A_NUMBER
    const result = buildReviewDraft(baseline, input, null, today, PROBE_WEIGHT_KG, visit, device)
    if (result.kind !== 'draft') return null
    const { error: invalid } = validateMeasurement(result.draft, today)
    return invalid ? invalid.message + weightHint(input.weightKg) : null
  }

  function goBack(to: Step) {
    setError(null)
    setStep(to)
  }

  function nextPose(from: Pose, done: Pose[]) {
    const next = POSES.find((item) => item !== from && !done.includes(item) && POSES.indexOf(item) > POSES.indexOf(from))
    if (next) setPose(next)
    else setStep('done')
  }

  async function handleFile(file: File) {
    setBusy(true)
    setError(null)
    try {
      const image = await compressImage(file)
      const { error: failure } = await savePhoto(householdId, userId, today, pose, image, linkedId)
      if (failure) {
        setError(failure.message)
        return
      }
      const done = photosDone.includes(pose) ? photosDone : [...photosDone, pose]
      setPhotosDone(done)
      nextPose(pose, done)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No hemos podido subir la foto.')
    } finally {
      setBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  function leave(to: string) {
    finished.current = true
    clearReviewDraft(userId)
    void navigate(to)
  }

  async function finish(to: string, day: string | null = nextOn || null) {
    setBusy(true)
    setError(null)
    const { error: failure } = await saveNextReview(householdId, userId, day)
    setBusy(false)
    if (failure) {
      setError(failure.message)
      return
    }
    leave(to)
  }

  const subtitle = step === 'done' ? formatDayInline(today) : `Paso ${STEP_INDEX[step]} de 3 · ${step === 'girths' ? 'solo lo que midas' : formatDayInline(today)}`

  const previous = PREVIOUS_STEP[step]
  const balanceDone = reviewedOn?.includes(today) ?? false
  // Sin medida ni fotos, la revisión no se da por hecha: la fecha solo se mueve si se elige.
  const emptyChoice = !measuresSaved && photosDone.length === 0 ? emptyReviewChoice(profile, today) : null
  const girthsSaved = GIRTH_FIELDS.filter(({ key }) => girths[key].trim() !== '').length
  const scaleSaved = Object.values(tanita).some((value) => value.trim() !== '')
  const measuresSummary = [scaleSaved ? 'Báscula' : null, girthsSaved ? `${girthsSaved} ${girthsSaved === 1 ? 'perímetro' : 'perímetros'}` : null]
    .filter(Boolean)
    .join(' y ')

  return (
    <>
      <PageHeader
        title={`Revisión · ${STEP_TITLE[step]}`}
        subtitle={subtitle}
        person={undefined}
        action={
          previous ? (
            <button type="button" aria-label={`Volver a ${STEP_TITLE[previous]}`} disabled={busy} onClick={() => goBack(previous)} className={HEADER_BUTTON}>
              <ArrowLeft className="size-5" strokeWidth={1.9} aria-hidden />
            </button>
          ) : (
            <Link to={progressPath(userId)} aria-label="Salir de la revisión" className={HEADER_BUTTON}>
              <ArrowLeft className="size-5" strokeWidth={1.9} aria-hidden />
            </Link>
          )
        }
      />
      <div className="flex flex-col gap-3">
        <Steps step={step} />
        {step === 'tanita' && (
          <>
            <VisitCheckbox checked={visit} onChange={setVisit} />
            <Card>
              <Segmented label="Báscula" options={DEVICE_OPTIONS} value={device} onChange={setDevice} />
              <p className="text-label font-normal text-muted-foreground">Lo que marca la báscula hoy, {name}. Lo vacío no se guarda.</p>
              <div className="grid grid-cols-2 gap-2">
                {TANITA_FIELDS.map(({ key, label }) => (
                  <Field key={key} label={label} type="text" inputMode="decimal" className="tabular-nums" value={tanita[key]} onChange={(event) => setTanita((current) => ({ ...current, [key]: event.target.value }))} />
                ))}
              </div>
            </Card>
            <Alert error={error} />
            <Actions skipLabel="Saltar" nextLabel="Siguiente" busy={busy} onSkip={() => leaveTanita(true)} onNext={() => leaveTanita(false)} />
          </>
        )}
        {step === 'girths' && (
          <>
            <Card>
              <div className="grid grid-cols-2 gap-2">
                {GIRTH_FIELDS.map(({ key, label }) => (
                  <Field key={key} label={`${label} (cm)`} type="text" inputMode="decimal" className="tabular-nums" value={girths[key]} onChange={(event) => setGirths((current) => ({ ...current, [key]: event.target.value }))} />
                ))}
              </div>
              {needsWeight && (
                <Field label="Peso de hoy (kg)" type="text" inputMode="decimal" required className="tabular-nums" value={extraWeight} onChange={(event) => setExtraWeight(event.target.value)} />
              )}
              <p className="text-label font-normal text-muted-foreground">Mide a la misma altura que la última vez. Lo vacío no se guarda.</p>
            </Card>
            <Alert error={error} />
            <Actions skipLabel="Saltar" nextLabel="Siguiente" busy={busy} onSkip={() => void leaveGirths(true)} onNext={() => void leaveGirths(false)} />
          </>
        )}
        {step === 'photos' && (
          <>
            <div role="group" aria-label="Postura" className="flex gap-2">
              {POSES.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={item === pose}
                  onClick={() => setPose(item)}
                  className={cn(
                    'flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-control border px-2 text-body font-[650] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
                    item === pose ? 'border-primary bg-primary/10' : 'border-border bg-card',
                  )}
                >
                  {photosDone.includes(item) && <Check className="size-4 text-primary" strokeWidth={2.2} aria-hidden />}
                  {POSE_LABEL[item]}
                  {photosDone.includes(item) && <span className="sr-only"> (hecha)</span>}
                </button>
              ))}
            </div>
            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-card bg-secondary dark:bg-border">
              <Silhouette pose={pose} />
              <span className="absolute inset-x-0 bottom-2 text-center text-label font-normal text-muted-foreground">Encaja el cuerpo en la silueta</span>
            </div>
            <p className="flex items-start gap-2 text-label font-normal text-muted-foreground">
              Misma luz, misma ropa y en ayunas, como la última vez.
            </p>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              aria-label={`Foto de ${POSE_INLINE[pose]}`}
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void handleFile(file)
              }}
            />
            <Alert error={error} />
            <Button type="button" className="min-h-11" disabled={busy} onClick={() => fileInput.current?.click()}>
              <Camera aria-hidden />
              {busy ? 'Subiendo…' : photosDone.includes(pose) ? `Repetir la foto de ${POSE_INLINE[pose]}` : `Hacer foto de ${POSE_INLINE[pose]}`}
            </Button>
            <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => nextPose(pose, photosDone)}>
              {POSES.indexOf(pose) === POSES.length - 1 ? 'Saltar y terminar' : 'Saltar esta foto'}
            </Button>
            <p className="text-center text-label font-normal text-muted-foreground">Solo tú ves tus fotos, y tu nutricionista si le das acceso.{' '}
              {linkedId ? 'Se vinculan a las medidas de hoy.' : 'Sin medidas de hoy, se guardan sin vincular.'}
            </p>
          </>
        )}
        {step === 'done' && emptyChoice && (
          <>
            <Card>
              <div className="flex flex-col gap-1">
                <h2 className="text-section">No has apuntado nada</h2>
                <p className="text-muted-foreground">{emptyChoice.text}</p>
              </div>
              <div className="flex flex-col gap-2">
                <Button type="button" className="min-h-11" disabled={busy} onClick={() => leave(progressPath(userId))}>
                  {emptyChoice.keepLabel}
                </Button>
                {emptyChoice.moveLabel && (
                  <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void finish(progressPath(userId), defaultNextReview(today))}>
                    {busy ? 'Guardando…' : emptyChoice.moveLabel}
                  </Button>
                )}
              </div>
            </Card>
            <Alert error={error} />
          </>
        )}
        {step === 'done' && !emptyChoice && (
          <>
            <Card>
              <ul className="flex flex-col gap-2 text-body">
                <Tick done={measuresSaved} detail={measuresSaved ? measuresSummary : undefined}>
                  {measuresSaved ? 'Medidas de hoy guardadas' : 'No has apuntado medidas.'}
                </Tick>
                <Tick done={photosDone.length > 0}>
                  {photosDone.length === 0
                    ? 'Sin fotos.'
                    : `${photosDone.length === 3 ? '3 fotos' : `${photosDone.length} de 3 fotos`}, ${linkedId ? 'vinculadas a las medidas de hoy' : 'sin vincular a unas medidas'}`}
                </Tick>
              </ul>
              <Field
                label="Próxima revisión"
                type="date"
                min={today}
                value={nextOn}
                onChange={(event) => setNextOn(event.target.value)}
                hint="Cada 14 días por defecto; la puedes cambiar."
              />
            </Card>
            <Alert error={error} />
            {balanceDone ? (
              <Button type="button" className="min-h-11" disabled={busy} onClick={() => void finish(progressPath(userId))}>
                {busy ? 'Guardando…' : 'Terminar'}
              </Button>
            ) : (
              <Card>
                <div className="flex items-start gap-3">
                  <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-primary text-label font-bold text-primary">
                    2
                  </span>
                  <div className="flex min-w-0 flex-col gap-1">
                    <h2 className="text-section">Te queda la segunda parte</h2>
                    <p className="text-muted-foreground">Cómo han ido las últimas 4 semanas y cómo te has encontrado. Son 2 minutos.</p>
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <Button type="button" className="min-h-11" disabled={busy} onClick={() => void finish(progressBalancePath())}>
                    {busy ? 'Guardando…' : 'Ver cómo ha ido'}
                  </Button>
                  <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void finish(progressPath(userId))}>
                    Ahora no
                  </Button>
                </div>
                <p className="text-label font-normal text-muted-foreground">Si lo dejas, te espera en la tarjeta «Revisión» de Progreso.</p>
              </Card>
            )}
          </>
        )}
      </div>
      <LeaveGuard
        when={() => started && !finished.current}
        question="¿Salir de la revisión?"
        detail="Lo que has apuntado se queda en este móvil como borrador de hoy. Podrás seguir donde lo dejaste."
        className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-md"
      />
    </>
  )
}

function Tick({ done, detail, children }: { done: boolean; detail?: string; children: string }) {
  return (
    <li className="flex items-start gap-2.5">
      {done && <Check className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={2.4} aria-hidden />}
      <span className="flex min-w-0 flex-col">
        <span>{children}</span>
        {detail && <span className="text-label font-normal text-muted-foreground">{detail}</span>}
      </span>
    </li>
  )
}

function Alert({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <p role="alert" className="text-body text-destructive">
      {error}
    </p>
  )
}

function Actions({ skipLabel, nextLabel, busy, onSkip, onNext }: { skipLabel: string; nextLabel: string; busy: boolean; onSkip: () => void; onNext: () => void }) {
  return (
    <div className="sticky bottom-[calc(1rem+env(safe-area-inset-bottom))] z-10 flex gap-2 rounded-card bg-card p-2 shadow-flotante dark:ring-1 dark:ring-border">
      <Button type="button" variant="outline" className="min-h-11 flex-1" disabled={busy} onClick={onSkip}>
        {skipLabel}
      </Button>
      <Button type="button" className="min-h-11 flex-1" disabled={busy} onClick={onNext}>
        {busy ? 'Guardando…' : nextLabel}
      </Button>
    </div>
  )
}

// El asistente de la revisión de cada 2 semanas: báscula → perímetros → 3 fotos. Cada paso se puede saltar.
export function ReviewPage() {
  const auth = useAuth()
  const [params] = useSearchParams()
  const meId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const { state, changeMeasurements } = useProgressData(householdId, meId)
  if (auth.status !== 'signedIn' || !auth.membership) return null
  // La revisión (y sus fotos) es de la propia persona.
  if ((params.get(PERSON_PARAM) ?? meId) !== meId) return <Navigate to={progressPath(params.get(PERSON_PARAM) ?? undefined)} replace />
  if (state.status === 'loading') return <ReviewSkeleton />
  if (state.status === 'failed') {
    return (
      <p role="alert" className="text-body text-destructive">
        No hemos podido cargar la revisión. Vuelve a intentarlo en un momento.
      </p>
    )
  }
  const member = state.members.find((item) => item.userId === meId)
  return (
    <ReviewWizard
      householdId={auth.membership.householdId}
      userId={meId}
      today={todayISO()}
      name={member?.displayName ?? ''}
      profile={state.profile}
      measurements={state.measurements}
      onMeasurement={(saved) => changeMeasurements((current) => [...current.filter((item) => item.id !== saved.id), saved])}
    />
  )
}

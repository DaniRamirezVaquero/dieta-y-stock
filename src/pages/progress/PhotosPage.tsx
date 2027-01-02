import { Plus, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { BackLink } from '@/components/BackLink'
import { useAuth } from '@/auth/useAuth'
import { Field } from '@/components/Field'
import { PhotosSkeleton } from '@/components/screenSkeletons'
import { NativeSelect } from '@/components/NativeSelect'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDayRecent, todayISO } from '@/lib/dates'
import { compressImage } from '@/lib/imageCompress'
import { changeBetween, metricById } from '@/lib/measureStats'
import type { Measurement } from '@/lib/profiles'
import {
  chronological,
  daysWithPose,
  measurementDetails,
  measurementSummary,
  nearestMeasurement,
  photoDayProblem,
  photoOf,
  PHOTO_MIN_DAY,
  POSE_LABEL,
  POSES,
  type Pose,
  type ProgressPhoto,
} from '@/lib/progressPhotos'
import { deletePhoto, linkPhoto, savePhoto } from '@/lib/progressPhotosData'
import { DAY_PHOTO_PARAM, progressPath } from '@/routes/paths'
import { ChangeChip } from './MeasureCards'
import { PhotoImage } from './PhotoImage'
import { usePhotos } from './usePhotos'
import { useProgressData } from './useProgressData'

type Change = (update: (current: ProgressPhoto[]) => ProgressPhoto[]) => void

const measurementOptions = (measurements: readonly Measurement[], today: string) =>
  measurements.map((item) => ({ value: item.id, label: formatDayRecent(item.measuredOn, today) }))

// Para una foto sin vincular: elegir las medidas (de partida, las más cercanas a su fecha).
function LinkForm({ photo, measurements, today, onLinked }: { photo: ProgressPhoto; measurements: Measurement[]; today: string; onLinked: (photo: ProgressPhoto) => void }) {
  const [chosen, setChosen] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const options = measurementOptions(measurements, today)
  const selected = chosen || nearestMeasurement(measurements, photo.takenOn)?.id || options[0]?.value
  if (!selected) return null

  return (
    <div className="flex flex-col gap-2">
      <NativeSelect label="Medidas del" value={selected} onChange={setChosen} options={options} />
      <Button
        type="button"
        className="min-h-11"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          const { error: failure } = await linkPhoto(photo.id, selected)
          setBusy(false)
          if (failure) setError(failure.message)
          else onLinked({ ...photo, measurementId: selected })
        }}
      >
        Vincular a esas medidas
      </Button>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

type PhotoViewProps = {
  photo: ProgressPhoto
  measurements: Measurement[]
  measurement: Measurement | null
  today: string
  onLinked: (photo: ProgressPhoto) => void
  onClose: () => void
  onDelete: (photo: ProgressPhoto) => Promise<string | null>
}

// Una foto a pantalla completa con su fecha y el resumen de las medidas a las que está vinculada. Borrar pide un segundo toque.
function PhotoView({ photo, measurements, measurement, today, onLinked, onClose, onDelete }: PhotoViewProps) {
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const details = measurementDetails(measurement)
  return (
    <div role="dialog" aria-modal="true" aria-label={`Foto de ${POSE_LABEL[photo.pose].toLowerCase()} del ${formatDayRecent(photo.takenOn, today)}`} className="animate-in fade-in-0 duration-250 ease-enter motion-safe:zoom-in-95 fixed inset-0 z-30 flex flex-col gap-3 overflow-y-auto bg-background p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <h2 className="text-title tabular-nums">
            {POSE_LABEL[photo.pose]} · {formatDayRecent(photo.takenOn, today)}
          </h2>
          <p className="text-label font-normal text-muted-foreground">
            {measurement ? `Medidas del ${formatDayRecent(measurement.measuredOn, today)}` : 'Sin vincular a unas medidas'}
          </p>
        </div>
        <Button type="button" variant="outline" size="icon" aria-label="Cerrar la foto" autoFocus onClick={onClose}>
          <X aria-hidden />
        </Button>
      </div>
      <PhotoImage path={photo.storagePath} alt={`${POSE_LABEL[photo.pose]}, ${formatDayRecent(photo.takenOn, today)}`} className="aspect-[3/4] w-full rounded-card" />
      {details.length > 0 && <p className="text-body tabular-nums">{details.join(' · ')}</p>}
      {!photo.measurementId && <LinkForm photo={photo} measurements={measurements} today={today} onLinked={onLinked} />}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <Button
        type="button"
        variant="destructive"
        className="min-h-11"
        onClick={async () => {
          if (!confirm) {
            setConfirm(true)
            return
          }
          const message = await onDelete(photo)
          if (message) setError(message)
        }}
      >
        {confirm ? 'Pulsa otra vez para borrar la foto' : 'Borrar foto'}
      </Button>
    </div>
  )
}

type SlotProps = { photo: ProgressPhoto; measurement: Measurement | null; today: string; onOpen: (photo: ProgressPhoto) => void }

function ComparisonPhoto({ photo, measurement, today, onOpen }: SlotProps) {
  const summary = measurementSummary(measurement)
  return (
    <figure className="flex min-w-0 flex-col gap-1.5">
      <button type="button" onClick={() => onOpen(photo)} className="rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring">
        <PhotoImage path={photo.storagePath} alt={`${POSE_LABEL[photo.pose]}, ${formatDayRecent(photo.takenOn, today)}. Abrir.`} className="aspect-[3/4] w-full rounded-card" />
      </button>
      <figcaption className="flex flex-col">
        <b className="text-body tabular-nums">{formatDayRecent(photo.takenOn, today)}</b>
        <span className="text-label font-normal tabular-nums text-muted-foreground [overflow-wrap:anywhere]">{summary.length > 0 ? summary.join(' · ') : 'Sin medidas vinculadas'}</span>
      </figcaption>
    </figure>
  )
}

type LooseProps = {
  householdId: string
  userId: string
  today: string
  measurements: Measurement[]
  saves: number
  onSaved: (photo: ProgressPhoto) => void
  onLinked: (photo: ProgressPhoto) => void
}

// Miniatura de lo que se acaba de guardar, para verlo sin moverse del formulario.
function SavedPhoto({ photo, today, children }: { photo: ProgressPhoto; today: string; children?: React.ReactNode }) {
  const name = `${POSE_LABEL[photo.pose]} · ${formatDayRecent(photo.takenOn, today)}`
  return (
    <div className="flex items-center gap-3">
      <PhotoImage path={photo.storagePath} alt={`Foto guardada: ${name}`} className="aspect-[3/4] w-16 shrink-0 rounded-inner" />
      <p className="min-w-0 text-body">
        <b className="tabular-nums">{name}</b> guardada.{children}
      </p>
    </div>
  )
}

// «Foto suelta»: postura y fecha (hoy por defecto); al guardarla ofrece vincularla a las medidas más cercanas.
function LoosePhoto({ householdId, userId, today, measurements, saves, onSaved, onLinked }: LooseProps) {
  const [pose, setPose] = useState<Pose>('front')
  const [day, setDay] = useState(today)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<ProgressPhoto | null>(null)
  const [other, setOther] = useState(false)
  const [chosen, setChosen] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const confirmation = useRef<HTMLDivElement>(null)
  // Lo recién guardado puede quedar bajo el borde de la pantalla: se lleva a la vista una vez.
  useEffect(() => {
    if (saved) confirmation.current?.scrollIntoView?.({ block: 'nearest' })
  }, [saved])
  const dayErrorId = useId()
  const dayProblem = photoDayProblem(day, today)
  const proposal = saved ? nearestMeasurement(measurements, saved.takenOn) : null

  async function handleFile(file: File) {
    setBusy(true)
    setError(null)
    try {
      const image = await compressImage(file)
      const { data, error: failure } = await savePhoto(householdId, userId, day, pose, image, null)
      if (failure) {
        setError(failure.message)
        return
      }
      onSaved(data)
      setSaved(data)
      setOther(false)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No hemos podido subir la foto.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  async function link(measurementId: string) {
    if (!saved) return
    setBusy(true)
    const { error: failure } = await linkPhoto(saved.id, measurementId)
    setBusy(false)
    if (failure) {
      setError(failure.message)
      return
    }
    onLinked({ ...saved, measurementId })
    setSaved(null)
  }

  const options = measurementOptions(measurements, today)
  const linked = saved?.measurementId ? measurements.find((item) => item.id === saved.measurementId) : undefined
  const selected = chosen || proposal?.id || options[0]?.value || ''

  return (
    <Card>
      <Segmented label="Postura" showLabel options={POSES.map((item) => ({ value: item, label: POSE_LABEL[item] }))} value={pose} onChange={setPose} />
      <Field label="Fecha" type="date" min={PHOTO_MIN_DAY} max={today} value={day} onChange={(event) => setDay(event.target.value)} hint="Si ya hay una de esa postura ese día, la sustituye." errorId={dayProblem ? dayErrorId : undefined} />
      {dayProblem && (
        <p id={dayErrorId} role="alert" className="text-body text-destructive">
          {dayProblem}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label="Elegir la foto suelta"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file && !dayProblem) void handleFile(file)
        }}
      />
      <Button
        type="button"
        // Con la foto recién subida sin vincular, manda «Vincular» (issue 471).
        variant={saved && !saved.measurementId ? 'outline' : 'default'}
        className="min-h-11"
        disabled={busy || dayProblem !== null} onClick={() => input.current?.click()}>
        {busy ? 'Subiendo…' : 'Elegir foto'}
      </Button>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      {saved?.measurementId && (
        <div ref={confirmation} className="scroll-mb-24 border-t border-border pt-3" aria-live="polite">
          <SavedPhoto key={saves} photo={saved} today={today}>
            {' '}
            Sigue vinculada a las medidas{linked ? ` del ${formatDayRecent(linked.measuredOn, today)}` : ' que tenía'}.
          </SavedPhoto>
        </div>
      )}
      {saved && !saved.measurementId && (
        <div ref={confirmation} className="flex scroll-mb-24 flex-col gap-2 border-t border-border pt-3" aria-live="polite">
          <SavedPhoto key={saves} photo={saved} today={today} />
          {proposal ? (
            <p className="text-label font-normal text-muted-foreground">
              ¿La vinculamos a las medidas del {formatDayRecent(proposal.measuredOn, today)}? Es el conjunto más cercano.
            </p>
          ) : (
            <p className="text-label font-normal text-muted-foreground">No hay unas medidas cerca de esa fecha. Puedes elegir otras o dejarla sin vincular.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {proposal && (
              <Button type="button" className="min-h-11 flex-1" disabled={busy} onClick={() => void link(proposal.id)}>
                Vincular al {formatDayRecent(proposal.measuredOn, today)}
              </Button>
            )}
            {options.length > 0 && (
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setOther((current) => !current)}>
                Otra fecha
              </Button>
            )}
          </div>
          {other && (
            <>
              <NativeSelect label="Medidas del" value={selected} onChange={setChosen} options={options} />
              <Button type="button" className="min-h-11" disabled={busy || !selected} onClick={() => void link(selected)}>
                Vincular a esa fecha
              </Button>
            </>
          )}
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => setSaved(null)}>
            Dejar sin vincular
          </Button>
        </div>
      )}
    </Card>
  )
}

type ContentProps = { householdId: string; userId: string; measurements: Measurement[]; photos: ProgressPhoto[]; changePhotos: Change; initialDay: string | null }

function PhotosContent({ householdId, userId, measurements, photos, changePhotos, initialDay }: ContentProps) {
  const today = todayISO()
  const firstPose = useMemo(() => {
    const withDay = initialDay ? POSES.find((pose) => photoOf(photos, initialDay, pose)) : undefined
    return withDay ?? POSES.find((pose) => photos.some((photo) => photo.pose === pose)) ?? 'front'
  }, [photos, initialDay])
  const [pose, setPose] = useState<Pose>(firstPose)
  const [beforeDay, setBeforeDay] = useState<string | null>(null)
  const [afterDay, setAfterDay] = useState<string | null>(initialDay)
  const [adding, setAdding] = useState(photos.length === 0)
  const [viewing, setViewing] = useState<ProgressPhoto | null>(null)
  // Sustituir una foto reutiliza su ruta: al subir se vuelven a pedir las imágenes.
  const [saves, setSaves] = useState(0)
  const measurementById = useMemo(() => new Map(measurements.map((item) => [item.id, item])), [measurements])
  const days = daysWithPose(photos, pose)
  // Se parte de la elegida (o la más reciente) y la elegida (o la anterior a esa) y se ordenan por fecha: así tampoco
  // quedan cruzadas al borrar una foto o al entrar con la fecha de la más antigua.
  const second = afterDay && days.includes(afterDay) ? afterDay : (days[0] ?? null)
  const first = beforeDay && days.includes(beforeDay) && beforeDay !== second ? beforeDay : (days.find((day) => second && day < second) ?? days.find((day) => day !== second) ?? null)
  const [before, after] = first && second ? chronological(first, second) : [first, second]
  function choose(a: string, b: string) {
    const [older, newer] = chronological(a, b)
    setBeforeDay(older)
    setAfterDay(newer)
  }
  const photoBefore = before ? photoOf(photos, before, pose) : null
  const photoAfter = after ? photoOf(photos, after, pose) : null
  const measureOf = (photo: ProgressPhoto | null) => (photo?.measurementId ? (measurementById.get(photo.measurementId) ?? null) : null)
  const mBefore = measureOf(photoBefore)
  const mAfter = measureOf(photoAfter)
  const options = days.map((day) => ({ value: day, label: formatDayRecent(day, today) }))
  const changes = [
    { label: 'Peso', id: 'peso', from: mBefore?.weightKg, to: mAfter?.weightKg },
    { label: '% graso', id: 'grasa', from: mBefore?.bodyFatPct, to: mAfter?.bodyFatPct },
    { label: 'Cintura', id: 'cintura', from: mBefore?.waistCm, to: mAfter?.waistCm },
  ].flatMap((item) => {
    const metric = metricById(item.id)
    return metric && item.from != null && item.to != null ? [{ label: item.label, change: changeBetween(metric, item.from, item.to, null) }] : []
  })

  const updatePhoto = (photo: ProgressPhoto) => changePhotos((current) => current.map((item) => (item.id === photo.id ? photo : item)))

  // La comparación pasa a la postura y la fecha de lo recién subido.
  function showSaved(photo: ProgressPhoto) {
    changePhotos((current) => [...current.filter((item) => item.id !== photo.id), photo])
    setPose(photo.pose)
    setBeforeDay(null)
    setAfterDay(photo.takenOn)
    setSaves((current) => current + 1)
  }

  async function handleDelete(photo: ProgressPhoto): Promise<string | null> {
    const { error } = await deletePhoto(photo)
    if (error) return error.message
    changePhotos((current) => current.filter((item) => item.id !== photo.id))
    setViewing(null)
    return null
  }

  return (
    <>
      <BackLink to={progressPath(userId)} label="Progreso" />
      <PageHeader
        title="Fotos"
        subtitle="Solo las ves tú, y tu nutricionista si le das acceso"
        action={
          <Button type="button" variant="outline" size="icon" aria-label={adding ? 'Cerrar «Foto suelta»' : 'Añadir una foto suelta'} aria-expanded={adding} onClick={() => setAdding((current) => !current)}>
            <Plus aria-hidden />
          </Button>
        }
      />
      <div className="flex flex-col gap-3">
        <Segmented label="Postura" options={POSES.map((item) => ({ value: item, label: POSE_LABEL[item] }))} value={pose} onChange={setPose} />
        {days.length === 0 ? (
          <Card>
            <p className="text-body text-muted-foreground">Aún no hay fotos de {POSE_LABEL[pose].toLowerCase()}. Se hacen en la revisión o puedes añadir una suelta con el botón +.</p>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {[photoBefore, photoAfter].map(
                (photo) => photo && <ComparisonPhoto key={`${photo.id}-${saves}`} photo={photo} measurement={measureOf(photo)} today={today} onOpen={setViewing} />,
              )}
              {days.length === 1 && (
                <p className="flex aspect-[3/4] items-center justify-center rounded-card bg-secondary p-3 text-center text-label font-normal text-muted-foreground dark:bg-border">
                  Para comparar falta una foto de {POSE_LABEL[pose].toLowerCase()} de otro día.
                </p>
              )}
            </div>
            {days.length > 1 && (
              <div className="grid grid-cols-2 gap-3">
                <NativeSelect label="Antes" value={before ?? ''} onChange={(day) => after && choose(day, after)} options={options.filter((option) => option.value !== after)} />
                <NativeSelect label="Después" value={after ?? ''} onChange={(day) => before && choose(before, day)} options={options.filter((option) => option.value !== before)} />
              </div>
            )}
            {changes.length > 0 && photoBefore && photoAfter && (
              <Card>
                <p className="text-section">Cambio entre las dos</p>
                <ul className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5">
                  {changes.map((item) => (
                    <li key={item.label} className="contents">
                      <span className="text-label font-normal text-muted-foreground">{item.label}</span>
                      <span>
                        <ChangeChip change={item.change} />
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}
        {adding && (
          <>
            <h2 className="pt-[18px] text-section">Foto suelta</h2>
            <LoosePhoto
              householdId={householdId}
              userId={userId}
              today={today}
              measurements={measurements}
              saves={saves}
              onSaved={showSaved}
              onLinked={updatePhoto}
            />
          </>
        )}
      </div>
      {viewing && (
        <PhotoView
          key={viewing.id}
          photo={viewing}
          measurements={measurements}
          measurement={measureOf(viewing)}
          today={today}
          onLinked={(photo) => {
            updatePhoto(photo)
            // Si se cerró mientras se guardaba, no se vuelve a abrir.
            setViewing((current) => (current?.id === photo.id ? photo : current))
          }}
          onClose={() => setViewing(null)}
          onDelete={handleDelete}
        />
      )}
    </>
  )
}

// Las fotos de la propia persona: ver, comparar dos revisiones por postura, añadir una suelta y borrar.
export function PhotosPage() {
  const auth = useAuth()
  const [params] = useSearchParams()
  const meId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const { state } = useProgressData(householdId, meId)
  const { state: photoState, change } = usePhotos(householdId, meId, true)
  if (auth.status !== 'signedIn' || !auth.membership) return null
  if (state.status === 'failed') return <Navigate to={progressPath()} replace />
  if (photoState.status === 'failed') {
    return (
      <p role="alert" className="text-body text-destructive">
        No hemos podido cargar las fotos. Vuelve a intentarlo en un momento.
      </p>
    )
  }
  if (state.status !== 'ready' || photoState.status !== 'ready') {
    return (
      <>
        <PageHeader title="Fotos" subtitle="Solo las ves tú, y tu nutricionista si le das acceso" />
        <PhotosSkeleton />
      </>
    )
  }
  return (
    <PhotosContent
      householdId={auth.membership.householdId}
      userId={meId}
      measurements={state.measurements}
      photos={photoState.photos}
      changePhotos={change}
      initialDay={params.get(DAY_PHOTO_PARAM)}
    />
  )
}

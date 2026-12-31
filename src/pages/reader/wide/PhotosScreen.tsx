import { useRef, useState } from 'react'
import { NativeSelect } from '@/components/NativeSelect'
import { Segmented } from '@/components/Segmented'
import { SkeletonFrame } from '@/components/Skeleton'
import { Button } from '@/components/ui/button'
import { daysBetween, formatDayRecent } from '@/lib/dates'
import { chronological, POSE_INLINE, POSE_LABEL, POSES, type Pose } from '@/lib/progressPhotos'
import type { ReaderReport } from '@/lib/readerReport'
import { photoChanges, photoDays, photoHeadline, type PhotoDay } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { wideSkeleton } from '../skeletonShapes'
import type { ReaderLayout } from '../useReaderLayout'
import type { ReaderPhotosState } from '../useReaderPhotos'
import { num } from './format'
import { Header } from './Header'
import { Card, CardTitle, Empty } from './ui'

// Con más fechas que estas, un desplegable: un segmentado no las enseñaría enteras.
const MAX_SEGMENTS = 5

type FigureProps = { side: 'Antes' | 'Después'; days: PhotoDay[]; day: PhotoDay; onDay: (day: string) => void; pose: Pose; today: string; onError: () => void }

function Figure({ side, days, day, onDay, pose, today, onError }: FigureProps) {
  const url = day.photos[pose]
  const options = days.map((item) => ({ value: item.day, label: formatDayRecent(item.day, today) }))
  const date = formatDayRecent(day.day, today)
  return (
    <figure className="flex min-w-0 flex-col gap-2.5 rounded-card bg-card p-3 shadow-recipiente">
      {days.length > 1 &&
        (days.length <= MAX_SEGMENTS ? (
          <Segmented label={`Fecha: ${side.toLowerCase()}`} value={day.day} onChange={onDay} options={options} />
        ) : (
          <NativeSelect label={`Fecha: ${side.toLowerCase()}`} hideLabel value={day.day} onChange={onDay} options={options} />
        ))}
      <div className="relative min-h-[420px] flex-1 overflow-hidden rounded-inner bg-secondary">
        {url ? (
          <img src={url} alt={`${POSE_LABEL[pose]}, ${date}`} onError={onError} className="absolute inset-0 size-full object-contain" />
        ) : (
          <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-body text-muted-foreground">
            No hay foto de {POSE_INLINE[pose]} el {date}
          </p>
        )}
      </div>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-2">
        <b className="text-[17px] tabular-nums">{date}</b>
        {day.caption && <span className="text-sm text-muted-foreground tabular-nums">{day.caption}</span>}
      </figcaption>
    </figure>
  )
}

export function PhotosScreen({ report, photos, layout }: { report: ReaderReport; photos: ReaderPhotosState; layout: Exclude<ReaderLayout, 'mobile'> }) {
  const [pose, setPose] = useState<Pose>('front')
  const [chosen, setChosen] = useState<[string, string] | null>(null)
  // Una dirección caducada se pide de nuevo, pero solo una vez: si sigue fallando, no se entra en bucle.
  const retried = useRef(false)
  const onError = () => {
    if (retried.current) return
    retried.current = true
    photos.reload()
  }

  const portrait = layout === 'portrait'
  const days = photos.status === 'ready' ? photoDays(photos.photos, report.measurements) : []
  const first = days.find((item) => item.day === chosen?.[0]) ?? days[0]
  const second = days.find((item) => item.day === chosen?.[1]) ?? days[days.length - 1]
  const lone = days.length === 1
  const headline = first && second && !lone ? photoHeadline(report.measurements, first.day, second.day) : lone ? 'Solo hay fotos de un día' : 'Fotos'
  const gap = first && second ? Math.abs(daysBetween(first.day, second.day)) : 0
  const sub = first && second && !lone ? (first.day === second.day ? 'Las dos fotos son del mismo día' : `${gap} ${gap === 1 ? 'día' : 'días'} entre las dos fotos`) : null
  const header = <Header report={report} lines={[headline]} sub={sub} compact={portrait} />

  if (report.photoCount === 0 || (photos.status === 'ready' && days.length === 0)) {
    return (
      <>
        {header}
        <Empty title="Aún no hay fotos" text={`Cuando ${report.person.name} guarde fotos de dos fechas, podrás compararlas aquí.`} />
      </>
    )
  }
  if (photos.status === 'failed') {
    return (
      <>
        {header}
        <Card className="flex flex-col items-start gap-3">
          <p role="alert" className="text-body">
            No se han podido cargar las fotos.
          </p>
          <Button type="button" onClick={photos.reload}>
            Reintentar
          </Button>
        </Card>
      </>
    )
  }
  if (!first || !second) {
    return (
      <>
        {header}
        <SkeletonFrame variant="reader-fotos">{wideSkeleton('fotos', layout)}</SkeletonFrame>
      </>
    )
  }

  const changes = photoChanges(report.measurements, first.day, second.day).filter((change) => change.metric.id !== 'fatKg')
  const figure = { days, pose, today: report.today, onError }
  return (
    <>
      {header}
      <div className={cn('grid flex-1 gap-3.5', portrait ? 'grid-cols-2' : lone ? 'grid-cols-[minmax(0,1fr)_284px]' : 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_284px]')}>
        <Figure {...figure} side="Antes" day={first} onDay={(day) => setChosen(chronological(day, second.day))} />
        {!lone && <Figure {...figure} side="Después" day={second} onDay={(day) => setChosen(chronological(first.day, day))} />}
        <Card className={cn('gap-4', portrait ? 'col-span-2 grid grid-cols-[250px_minmax(0,1fr)] gap-7' : 'flex flex-col')}>
          <div className="flex flex-col gap-2">
            <CardTitle>Postura</CardTitle>
            <Segmented label="Postura" value={pose} onChange={setPose} options={POSES.map((value) => ({ value, label: POSE_LABEL[value] }))} />
          </div>
          <div>
            <CardTitle>Qué cambia entre las dos</CardTitle>
            {changes.length === 0 ? (
              <p className="pt-2 text-body text-muted-foreground">{lone ? 'Con fotos de otra fecha se podrán comparar.' : 'No hay medidas cerca de las dos fechas para comparar.'}</p>
            ) : (
              <ul className="mt-2 divide-y border-t">
                {changes.map((change) => (
                  <li key={change.metric.id} className="flex min-h-[52px] flex-col justify-center py-1">
                    <p className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-[650]">{change.metric.label}</span>
                      <span className="text-[19px] font-[750] whitespace-nowrap tabular-nums">
                        {change.text}
                        <span className="text-xs font-semibold text-muted-foreground"> {change.metric.changeUnit}</span>
                      </span>
                    </p>
                    <p className="text-[13px] text-muted-foreground tabular-nums">
                      de {num(change.from)} a {num(change.to)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </>
  )
}

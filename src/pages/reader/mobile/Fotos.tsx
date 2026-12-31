import { useRef, useState } from 'react'
import { Segmented } from '@/components/Segmented'
import { SkeletonFrame } from '@/components/Skeleton'
import { Button } from '@/components/ui/button'
import { daysBetween, formatDayRecent } from '@/lib/dates'
import { chronological, POSE_LABEL, POSES, type Pose } from '@/lib/progressPhotos'
import { photoChanges, photoDays, photoHeadline, type BodyMetricId, type PhotoDay } from '@/lib/readerView'
import type { ReaderReport } from '@/lib/readerReport'
import { cn } from '@/lib/utils'
import { mobileSkeleton } from '../skeletonShapes'
import type { ReaderPhotosState } from '../useReaderPhotos'
import { one } from './format'
import { FOCUS } from './styles'
import { Card, Empty, Note, Title } from './ui'

const DIFF_ORDER: readonly BodyMetricId[] = ['weight', 'fatPct', 'muscle', 'waist', 'hip']

const between = (a: string, b: string): string => {
  const days = daysBetween(a, b)
  if (days < 14) return `${days} ${days === 1 ? 'día' : 'días'} entre las dos fotos`
  return `${Math.round(days / 7)} semanas entre las dos fotos`
}

type FigureProps = { item: PhotoDay; today: string; pose: Pose; onBroken: (url: string) => void; broken: ReadonlySet<string> }

function Figure({ item, today, pose, onBroken, broken }: FigureProps) {
  const url = item.photos[pose]
  const date = formatDayRecent(item.day, today)
  return (
    <figure className="flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-inner bg-secondary pt-2">
      <figcaption className="px-[11px] text-[15px] leading-tight font-bold tabular-nums">{date}</figcaption>
      {url && !broken.has(url) ? (
        <img src={url} alt={`${POSE_LABEL[pose]}, ${date}`} onError={() => onBroken(url)} className="h-[216px] w-full object-contain" />
      ) : (
        <p className="flex h-[216px] items-center justify-center px-3 text-center text-[13px] text-muted-foreground">{url ? 'No se ha podido cargar la foto' : `Sin foto de ${POSE_LABEL[pose].toLowerCase()} ese día`}</p>
      )}
      {item.caption && <p className="px-[11px] pb-2 text-xs text-muted-foreground tabular-nums">{item.caption}</p>}
    </figure>
  )
}

function DatePicker({ label, days, today, value, onChange }: { label: string; days: readonly PhotoDay[]; today: string; value: string; onChange: (day: string) => void }) {
  return (
    <div className="grid grid-cols-[62px_minmax(0,1fr)] items-center">
      <span className="text-[13.5px] font-[650]">{label}</span>
      <div role="group" aria-label={label} className="flex overflow-x-auto rounded-control bg-secondary px-0.5">
        {days.map(({ day }) => (
          <button key={day} type="button" aria-pressed={day === value} onClick={() => onChange(day)} className={cn('flex min-h-11 min-w-[52px] flex-1 items-center justify-center rounded-inner text-[12.5px] font-[650] whitespace-nowrap tabular-nums', FOCUS)}>
            <span className={cn('flex min-h-[38px] w-full items-center justify-center rounded-[13px] px-1', day === value ? 'bg-card shadow-elegido' : 'text-muted-foreground')}>{formatDayRecent(day, today)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function Fotos({ report, photos }: { report: ReaderReport; photos: ReaderPhotosState }) {
  const [pose, setPose] = useState<Pose>('front')
  const [chosen, setChosen] = useState<[string, string] | null>(null)
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set())
  // Las direcciones caducan: se piden otras una sola vez, para no entrar en bucle si la imagen no existe.
  const reloaded = useRef(false)
  const empty = <Empty title="Aún no hay fotos" text={`Cuando ${report.person.name} guarde fotos de dos fechas, podrás compararlas aquí.`} />
  if (report.photoCount === 0) return empty
  if (photos.status === 'failed') {
    return (
      <>
        <Title sub="Puede ser la conexión. Vuelve a intentarlo.">No se han podido cargar las fotos</Title>
        <Button type="button" className="self-start" onClick={photos.reload}>
          Reintentar
        </Button>
      </>
    )
  }
  if (photos.status !== 'ready') {
    return (
      <>
        <Title>Fotos</Title>
        <SkeletonFrame variant="reader-fotos">{mobileSkeleton('fotos')}</SkeletonFrame>
      </>
    )
  }
  const days = photoDays(photos.photos, report.measurements)
  if (days.length === 0) return empty
  const find = (day: string | undefined) => days.find((item) => item.day === day)
  const before = find(chosen?.[0]) ?? days[0]
  const after = find(chosen?.[1]) ?? days[days.length - 1]
  // La de la izquierda es siempre la más antigua.
  const choose = (a: string, b: string) => setChosen(chronological(a, b))
  const onBroken = (url: string) => {
    if (!reloaded.current) {
      reloaded.current = true
      photos.reload()
    } else setBroken((current) => new Set(current).add(url))
  }
  const single = days.length === 1
  const visits = [before, after].every((item) => report.measurements.some((measure) => measure.visit && measure.day === item.day))
  const sub = single ? 'Para comparar hacen falta fotos de dos fechas' : before.day === after.day ? 'Las dos fotos son del mismo día' : `${between(before.day, after.day)}${visits ? ', hechas en día de visita' : ''}`
  const changes = photoChanges(report.measurements, before.day, after.day)
  const rows = DIFF_ORDER.flatMap((id) => changes.filter((item) => item.metric.id === id))
  const figure = { today: report.today, pose, broken, onBroken }
  return (
    <>
      <Title sub={sub}>{single ? 'Solo hay fotos de un día' : photoHeadline(report.measurements, before.day, after.day)}</Title>
      <Segmented label="Postura" value={pose} onChange={setPose} options={POSES.map((value) => ({ value, label: POSE_LABEL[value] }))} />
      <Card className="p-2.5">
        <div className={cn('grid gap-2', !single && 'grid-cols-2')}>
          <Figure item={before} {...figure} />
          {!single && <Figure item={after} {...figure} />}
        </div>
        {!single && (
          <div className="flex flex-col gap-1 pt-2">
            <DatePicker label="Antes" days={days} today={report.today} value={before.day} onChange={(day) => choose(day, after.day)} />
            <DatePicker label="Después" days={days} today={report.today} value={after.day} onChange={(day) => choose(before.day, day)} />
          </div>
        )}
      </Card>
      {rows.length > 0 && (
        <Card className="pt-[9px] pb-[5px]">
          <h2 className="pb-1.5 text-base leading-tight font-bold">Qué cambia entre las dos</h2>
          <ul>
            {rows.map((item) => (
              <li key={item.metric.id} className="grid min-h-[27px] grid-cols-[minmax(0,1fr)_auto_84px] items-center border-t border-border tabular-nums">
                <span className="text-sm font-[650]">{item.metric.label}</span>
                <span className="text-[13px] text-muted-foreground">
                  {one(item.from)} → {one(item.to)}
                </span>
                <span className="text-right text-[15.5px] font-[750] whitespace-nowrap">
                  {item.text}
                  <span className="text-xs font-semibold text-muted-foreground"> {item.metric.changeUnit}</span>
                </span>
              </li>
            ))}
          </ul>
          {rows.some((item) => item.withinNoise) && <Note>≈ dentro del margen de error de la medida</Note>}
        </Card>
      )}
    </>
  )
}

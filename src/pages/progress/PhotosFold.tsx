import { Camera } from 'lucide-react'
import { Link } from 'react-router'
import { FoldSection } from '@/components/FoldSection'
import { formatDayRecent } from '@/lib/dates'
import { groupByDay, photosSummary, type ProgressPhoto } from '@/lib/progressPhotos'
import { photosPath } from '@/routes/paths'
import { PhotoImage } from './PhotoImage'
import type { PhotosState } from './usePhotos'

type PhotosFoldProps = { state: PhotosState; today: string; open: boolean; onToggle: () => void }

const RECENT_REVISIONS = 3

// «Fotos» dentro de las medidas: las últimas revisiones con foto y la entrada a verlas y compararlas. Solo la propia persona.
export function PhotosFold({ state, today, open, onToggle }: PhotosFoldProps) {
  const photos: ProgressPhoto[] = state.status === 'ready' ? state.photos : []
  const recent = groupByDay(photos).slice(0, RECENT_REVISIONS)
  return (
    <FoldSection id="fotos" icon={<Camera className="size-5 text-muted-foreground" strokeWidth={1.9} aria-hidden />} title="Fotos" summary={photos.length > 0 ? photosSummary(photos) : undefined} open={open} onToggle={onToggle}>
      <div className="flex flex-col gap-3 pt-2">
        {state.status === 'failed' && <p className="text-body text-muted-foreground">No hemos podido cargar las fotos. Vuelve a intentarlo en un momento.</p>}
        {state.status === 'ready' && recent.length === 0 && (
          <p className="text-body text-muted-foreground">Aún no hay fotos. Se hacen en la revisión o puedes añadir una suelta. Solo las ves tú, y tu nutricionista si le das acceso.</p>
        )}
        {recent.length > 0 && (
          <ul className="grid grid-cols-3 gap-2">
            {recent.map((set) => {
              const cover = set.photos[0]
              return (
                <li key={set.day} className="flex min-w-0 flex-col gap-1">
                  <PhotoImage path={cover.storagePath} alt={`Foto del ${formatDayRecent(set.day, today)}`} className="aspect-[3/4] rounded-inner" />
                  <span className="text-label tabular-nums">{formatDayRecent(set.day, today)}</span>
                </li>
              )
            })}
          </ul>
        )}
        <Link
          to={photosPath()}
          className="inline-flex min-h-11 items-center justify-center rounded-control border border-border bg-card px-4 text-body font-[650] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          {recent.length > 0 ? 'Ver y comparar' : 'Añadir una foto'}
        </Link>
      </div>
    </FoldSection>
  )
}

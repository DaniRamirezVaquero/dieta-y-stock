import { PackageX, Undo2 } from 'lucide-react'
import { ProductThumb } from '@/components/ProductThumb'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import { cn } from '@/lib/utils'

// Sin foto no se dibuja hueco: el nombre y los −/+ necesitan el ancho en una pantalla de 390 px.
export const REVIEW_THUMB_SIZE = 48

type PresenceReviewRowProps = {
  name: string
  thumbnailUrl?: string | null
  // null = no hace falta decir el sitio (la lista ya está filtrada).
  location: StorageLocation | null
  // Marcado como acabado en el borrador.
  finished: boolean
  disabled: boolean
  onToggle: () => void
}

// Fila de «Repasar el stock» de un alimento «hay / no hay»: sin cantidad, solo «Se acabó» o «Deshacer».
export function PresenceReviewRow({ name, thumbnailUrl = null, location, finished, disabled, onToggle }: PresenceReviewRowProps) {
  return (
    <li
      className={cn(
        'flex flex-col gap-1 rounded-card px-3 py-2 shadow-recipiente dark:ring-1 dark:ring-border',
        finished ? 'bg-secondary' : 'bg-card',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <ProductThumb url={thumbnailUrl} size={REVIEW_THUMB_SIZE} fallback="none" />
          <span className={cn('min-w-0 text-body font-[650]', finished && 'text-muted-foreground line-through')}>{name}</span>
        </span>
        {finished && <span className="shrink-0 text-body">Se acabó</span>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="flex flex-wrap items-center gap-1">
          {location && <Badge>{LOCATION_LABEL[location]}</Badge>}
          {finished ? <span className="text-label">antes Hay</span> : <Badge>Hay</Badge>}
        </span>
        <Button
          type="button"
          variant="ghost"
          disabled={disabled}
          aria-label={finished ? `Deshacer: ${name}` : `Se acabó: ${name}`}
          onClick={onToggle}
        >
          {finished ? <Undo2 strokeWidth={1.9} aria-hidden /> : <PackageX strokeWidth={1.9} aria-hidden />}
          {finished ? 'Deshacer' : 'Se acabó'}
        </Button>
      </div>
      <span className="sr-only" aria-live="polite">
        {finished ? `${name}: se acabó, antes había` : ''}
      </span>
    </li>
  )
}

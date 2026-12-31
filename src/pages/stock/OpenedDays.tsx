import { Minus, Package, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'

const MAX_DAYS_OPEN = 3650

type OpenedDaysProps = {
  days: number
  // Otra acción del envase en marcha.
  busy: boolean
  // Guardando los días: − y + siguen valiendo, cerrar el envase espera.
  saving: boolean
  onChange: (days: number) => void
  onClose: () => void
}

// Cuántos días lleva abierto un envase, corregible sin entrar en él, y la salida si no lo estaba.
export function OpenedDays({ days, busy, saving, onChange, onClose }: OpenedDaysProps) {
  const step = (dir: 1 | -1) => {
    const next = Math.min(MAX_DAYS_OPEN, Math.max(0, days + dir))
    if (!busy && next !== days) onChange(next)
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <div role="group" aria-label="Días que lleva abierto" className="flex w-full items-center gap-2">
        <span className="min-w-0 flex-1 text-body font-[650]">{days === 0 ? 'Abierto' : 'Abierto hace'}</span>
        {/* aria-disabled y no disabled: en el tope el foco no puede perderse. */}
        <Button type="button" size="icon" variant="outline" aria-label="Un día menos" aria-disabled={busy || days === 0 || undefined} className="aria-disabled:opacity-50" onClick={() => step(-1)}>
          <Minus strokeWidth={1.9} aria-hidden />
        </Button>
        <span aria-live="polite" className="text-quantity min-w-20 text-center tabular-nums">
          {days === 0 ? 'hoy' : `${days} ${days === 1 ? 'día' : 'días'}`}
        </span>
        <Button type="button" size="icon" variant="outline" aria-label="Un día más" aria-disabled={busy || undefined} className="aria-disabled:opacity-50" onClick={() => step(1)}>
          <Plus strokeWidth={1.9} aria-hidden />
        </Button>
      </div>
      <Button type="button" variant="ghost" className="-ml-3 text-muted-foreground" disabled={busy || saving} onClick={onClose}>
        <Package strokeWidth={1.9} aria-hidden />
        No estaba abierto
      </Button>
    </div>
  )
}

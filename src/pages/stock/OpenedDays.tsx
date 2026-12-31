import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'

const MAX_DAYS_OPEN = 3650

type OpenedDaysProps = { days: number; disabled: boolean; onChange: (days: number) => void }

// «Abierto hace − N días +», dentro de «Corregir»: no guarda nada hasta «Guardar».
export function OpenedDays({ days, disabled, onChange }: OpenedDaysProps) {
  const step = (dir: 1 | -1) => onChange(Math.min(MAX_DAYS_OPEN, Math.max(0, days + dir)))
  return (
    <div role="group" aria-label="Días que lleva abierto" className="flex items-center gap-2">
      <span className="min-w-0 flex-1 text-body font-[650]">{days === 0 ? 'Abierto' : 'Abierto hace'}</span>
      <Button type="button" size="icon" variant="outline" aria-label="Un día menos" disabled={disabled || days === 0} onClick={() => step(-1)}>
        <Minus strokeWidth={1.9} aria-hidden />
      </Button>
      <span aria-live="polite" className="text-quantity min-w-20 text-center tabular-nums">
        {days === 0 ? 'hoy' : `${days} ${days === 1 ? 'día' : 'días'}`}
      </span>
      <Button type="button" size="icon" variant="outline" aria-label="Un día más" disabled={disabled} onClick={() => step(1)}>
        <Plus strokeWidth={1.9} aria-hidden />
      </Button>
    </div>
  )
}

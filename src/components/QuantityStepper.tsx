import { Minus, Plus } from 'lucide-react'
import { useSlideDirection } from '@/components/slideDirection'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/nutrition'
import { cn } from '@/lib/utils'

const MAX = 10000

type QuantityStepperProps = {
  label: string
  value: number
  // La unidad que acompaña a la cifra («packs», «kg»).
  unit: string
  // Lo que suma o resta cada toque (0,5 para kg y l, 1 para el resto).
  step?: number
  onChange: (value: number) => void
}

const round = (value: number) => Math.round(value * 100) / 100

// Cantidad con «−» y «+» de 44 px y la cifra grande entre ambos: para pocas unidades, sin teclado.
export function QuantityStepper({ label, value, unit, step = 1, onChange }: QuantityStepperProps) {
  const direction = useSlideDirection(value)
  return (
    <div role="group" aria-label={label} className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-2">
      <Button type="button" size="icon" variant="outline" aria-label="Uno menos" disabled={value - step <= 0} onClick={() => onChange(round(value - step))}>
        <Minus strokeWidth={1.9} aria-hidden />
      </Button>
      <output aria-live="polite" className="flex h-11 min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-control border border-field-border bg-background px-2 tabular-nums">
        {/* La cifra llega desde abajo al subir y desde arriba al bajar. */}
        <span
          key={value}
          className={cn(
            'text-quantity',
            direction && 'animate-in fade-in-0 duration-150 ease-enter',
            direction === 'forward' && 'motion-safe:slide-in-from-bottom-2',
            direction === 'back' && 'motion-safe:slide-in-from-top-2',
          )}
        >
          {formatNumber(value, 2)}
        </span>
        <span className="truncate text-body font-semibold text-muted-foreground">{unit}</span>
      </output>
      <Button type="button" size="icon" variant="outline" aria-label="Uno más" disabled={value + step > MAX} onClick={() => onChange(round(value + step))}>
        <Plus strokeWidth={1.9} aria-hidden />
      </Button>
    </div>
  )
}

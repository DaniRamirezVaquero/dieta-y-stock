import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'

type CountStepperProps = {
  label: string
  value: number
  min: number
  max: number
  // Lo que va detrás de la cifra: «de 6», «paquetes».
  suffix: string
  disabled: boolean
  onChange: (value: number) => void
}

// Cuántos paquetes, con − y + de 44 px: son pocos, sin teclado.
export function CountStepper({ label, value, min, max, suffix, disabled, onChange }: CountStepperProps) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="min-w-0 flex-1 text-body font-[650]">{label}</span>
      <Button type="button" size="icon" variant="outline" aria-label="Uno menos" disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
        <Minus strokeWidth={1.9} aria-hidden />
      </Button>
      <span aria-live="polite" className="text-quantity min-w-6 text-center tabular-nums">
        {value}
      </span>
      <Button type="button" size="icon" variant="outline" aria-label="Uno más" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        <Plus strokeWidth={1.9} aria-hidden />
      </Button>
      <span className="text-body text-muted-foreground">{suffix}</span>
    </div>
  )
}

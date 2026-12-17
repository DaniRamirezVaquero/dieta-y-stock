import type { Ref } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type Props = {
  value: string
  onChange: (text: string) => void
  label: string
  // La unidad corta va dentro del campo («g»); si es larga, la dice quien llama debajo.
  unit?: string
  invalid?: boolean
  describedBy?: string
  id?: string
  ref?: Ref<HTMLInputElement>
  selectOnFocus?: boolean
  className?: string
}

// El campo de cantidad de una fila: 92 px con la unidad dentro, para que a 360 px nada se salga.
export function AmountField({ value, onChange, label, unit, invalid, describedBy, id, ref, selectOnFocus, className }: Props) {
  return (
    <div className={cn('relative w-[92px] shrink-0', className)}>
      <Input
        ref={ref}
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy || undefined}
        inputMode="decimal"
        autoComplete="off"
        className={cn('bg-background text-right text-base font-[650] tabular-nums', unit ? 'pr-7' : '')}
        value={value}
        onFocus={selectOnFocus ? (event) => event.target.select() : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {unit && (
        <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-label font-normal text-muted-foreground">
          {unit}
        </span>
      )}
    </div>
  )
}

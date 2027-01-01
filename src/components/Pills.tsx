import { Check, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

// Las pastillas solo funden el color (issue 462): fondo y borde en 120 ms, el texto cambia a los 50.
const TINT = '[transition:background-color_120ms_ease-out,border-color_120ms_ease-out,color_0s_50ms] motion-reduce:[transition:none]'

type PillsProps<T extends string> = {
  options: ReadonlyArray<{ value: T; label: string; icon?: LucideIcon }>
  // `bar`: botones grandes con icono, en una fila a partes iguales (la elección principal de la pantalla).
  variant?: 'pills' | 'bar'
  // null = ninguna elegida (p. ej. atenuadas porque manda otra cosa).
  value: T | null
  onChange: (value: T) => void
  // Qué se elige: lo oye el lector de pantalla.
  label: string
}

// Estado de 2 a 5 opciones: píldoras de 36 px con 44 px de zona táctil. La elegida va en albahaca con tic.
export function Pills<T extends string>({ options, value, onChange, label, variant = 'pills' }: PillsProps<T>) {
  if (variant === 'bar') return <ChoiceBar options={options} value={value} onChange={onChange} label={label} />
  // Con cuatro o más caben justas en una línea: sin tic (la elegida se ve por el relleno) y repartidas a partes iguales.
  const tight = options.length >= 4
  return (
    <div role="group" aria-label={label} className={cn('flex gap-2', tight ? 'gap-x-1.5' : 'flex-wrap gap-y-2.5')}>
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              tight ? 'px-2 text-[13.5px] flex-auto justify-center whitespace-nowrap' : 'px-4 text-sm',
              'relative inline-flex h-9 items-center gap-1.5 rounded-full border font-[650] after:absolute after:-inset-y-1 after:inset-x-0 after:content-[""] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
              TINT,
              selected
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-field-border bg-secondary text-foreground hover:bg-muted',
            )}
          >
            {selected && !tight && <Check className="size-4" strokeWidth={2.2} aria-hidden />}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

// Una fila de botones con icono y etiqueta debajo: 72 px de alto, cuatro iguales hasta 360 px.
function ChoiceBar<T extends string>({ options, value, onChange, label }: Omit<PillsProps<T>, 'variant'>): ReactNode {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1.5">
      {options.map((option) => {
        const selected = option.value === value
        const Icon = option.icon
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex min-h-[72px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-control border px-1 text-[13px] leading-tight font-[650] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
              TINT,
              selected ? 'border-primary bg-primary text-primary-foreground' : 'border-field-border bg-secondary text-foreground hover:bg-muted',
            )}
          >
            {Icon && <Icon className="size-6" strokeWidth={1.9} aria-hidden />}
            <span>{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}

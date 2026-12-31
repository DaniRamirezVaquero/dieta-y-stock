import { useId } from 'react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { SlidingPill } from './SlidingPill'

type SegmentedProps<T extends string> = {
  options: ReadonlyArray<{ value: T; label: string; leading?: ReactNode }>
  value: T
  onChange: (value: T) => void
  label: string
  // Etiqueta visible encima (formularios). Sin ella, el label solo lo oye el lector de pantalla.
  showLabel?: boolean
  // Dentro de un panel tintado (surface-tint): el carril pasa al fondo de página para no fundirse con él.
  inPanel?: boolean
  // Con muchas opciones (4), en dos filas de dos para que quepan en el móvil.
  twoColumns?: boolean
  // Cada opción tan ancha como su texto (#362: los sitios de Stock), sin píldora que se desliza.
  fit?: boolean
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  showLabel = false,
  inPanel = false,
  twoColumns = false,
  fit = false,
}: SegmentedProps<T>) {
  const labelId = useId()

  return (
    <div className="flex flex-col gap-1.5">
      {showLabel && (
        <span id={labelId} className="text-label">
          {label}
        </span>
      )}
      <div
        role="group"
        aria-label={showLabel ? undefined : label}
        aria-labelledby={showLabel ? labelId : undefined}
        className={cn(
          'relative rounded-control p-1',
          twoColumns ? 'grid grid-cols-2 gap-1' : 'flex',
          // En oscuro el carril de página es surface-dark: background-dark se fundiría con la página.
          inPanel ? 'bg-background' : 'bg-secondary dark:bg-card',
        )}
      >
        {!fit && <SlidingPill
          index={options.findIndex((option) => option.value === value)}
          count={options.length}
          columns={twoColumns ? 2 : options.length}
          pad={4}
          gap={twoColumns ? 4 : 0}
          className="rounded-inner bg-card shadow-elegido dark:bg-secondary"
        />}
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 overflow-hidden text-ellipsis whitespace-nowrap rounded-inner px-2 text-sm font-[650] text-muted-foreground transition-colors duration-200 ease-standard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none',
              option.value === value && 'text-foreground',
              fit && 'flex-auto',
              fit && option.value === value && 'bg-card shadow-elegido dark:bg-secondary',
            )}
          >
            {option.leading}<span className="truncate">{option.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

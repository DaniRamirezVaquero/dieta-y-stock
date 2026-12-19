import { useId } from 'react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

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
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  showLabel = false,
  inPanel = false,
  twoColumns = false,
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
          'rounded-control p-1',
          twoColumns ? 'grid grid-cols-2 gap-1' : 'flex',
          // En oscuro el carril de página es surface-dark: background-dark se fundiría con la página.
          inPanel ? 'bg-background' : 'bg-secondary dark:bg-card',
        )}
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
              className={cn(
              'inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 overflow-hidden text-ellipsis whitespace-nowrap rounded-inner px-2 text-sm font-[650] text-muted-foreground transition-[background-color,box-shadow] duration-200 ease-standard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none',
              option.value === value && 'bg-card text-foreground shadow-elegido dark:bg-secondary',
            )}
          >
            {option.leading}<span className="truncate">{option.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

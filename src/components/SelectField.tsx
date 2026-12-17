import { ChevronDown } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

type SelectFieldProps<T extends string> = {
  label: string
  // Algo pequeño junto a la etiqueta (por ejemplo una insignia «Sugerido»).
  labelAddon?: ReactNode
  hint?: string
  // Las opciones con `group` se muestran juntas bajo ese título, tras las que no tienen.
  options: ReadonlyArray<{ value: T; label: string; group?: string }>
  value: T
  onChange: (value: T) => void
  // id del mensaje de error del formulario; marca el campo como inválido y lo enlaza.
  errorId?: string
}

export function SelectField<T extends string>({ label, labelAddon, hint, options, value, onChange, errorId }: SelectFieldProps<T>) {
  const id = useId()
  const hintId = `${id}-hint`

  return (
    <div className="flex flex-col gap-1.5">
      {labelAddon ? (
        <div className="flex items-center gap-2">
          <Label htmlFor={id}>{label}</Label>
          {labelAddon}
        </div>
      ) : (
        <Label htmlFor={id}>{label}</Label>
      )}
      <div className="relative">
        <select
          id={id}
          value={value}
          aria-invalid={errorId ? true : undefined}
          aria-describedby={[hint ? hintId : null, errorId].filter(Boolean).join(' ') || undefined}
          onChange={(event) => onChange(event.target.value as T)}
          className={cn(
            'h-11 w-full min-w-0 appearance-none rounded-control border border-field-border bg-background py-1 pr-10 pl-3 text-body transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
          )}
        >
          {options
            .filter((option) => option.group === undefined)
            .map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          {[...new Set(options.flatMap((option) => (option.group === undefined ? [] : [option.group])))].map((group) => (
            <optgroup key={group} label={group}>
              {options
                .filter((option) => option.group === group)
                .map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-muted-foreground"
          strokeWidth={1.9}
          aria-hidden
        />
      </div>
      {hint && (
        <p id={hintId} className="text-label font-normal text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}

import { ChevronDown } from 'lucide-react'
import { useId } from 'react'
import { Label } from '@/components/ui/label'

type Option<T extends string> = { value: T; label: string }

type NativeSelectProps<T extends string> = {
  label: string
  value: T
  onChange: (value: T) => void
  options?: ReadonlyArray<Option<T>>
  groups?: ReadonlyArray<{ label: string; options: ReadonlyArray<Option<T>> }>
  hint?: string
  // La etiqueta solo la oye el lector de pantalla (el contexto ya está a la vista).
  hideLabel?: boolean
  disabled?: boolean
  // Como `disabled` pero sin perder el foco: el cambio lo ignora quien llama.
  ariaDisabled?: boolean
  // Texto con el desplegable cerrado, si el de la opción elegida no cabe (la lista los enseña enteros).
  shownText?: string
}

export function NativeSelect<T extends string>({
  label,
  value,
  onChange,
  options = [],
  groups = [],
  hint,
  hideLabel = false,
  disabled = false,
  ariaDisabled = false,
  shownText,
}: NativeSelectProps<T>) {
  const id = useId()
  const hintId = `${id}-hint`

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className={hideLabel ? 'sr-only' : undefined}>
        {label}
      </Label>
      <div className="relative flex items-center">
        <select
          id={id}
          value={value}
          disabled={disabled}
          aria-disabled={ariaDisabled || undefined}
          aria-describedby={hint ? hintId : undefined}
          onChange={(event) => onChange(event.target.value as T)}
          className={`peer h-11 w-full appearance-none rounded-control border border-field-border bg-background pr-10 pl-3 text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring disabled:opacity-50 aria-disabled:opacity-50 ${shownText === undefined ? '' : 'text-transparent *:text-foreground'}`}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
          {groups.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {shownText !== undefined && (
          <span aria-hidden data-testid="select-shown" className="pointer-events-none absolute right-10 left-3 truncate text-body peer-disabled:opacity-50">
            {shownText}
          </span>
        )}
        <ChevronDown className="pointer-events-none absolute right-3 size-5 text-muted-foreground" aria-hidden />
      </div>
      {hint && (
        <p id={hintId} className="text-label font-normal text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}

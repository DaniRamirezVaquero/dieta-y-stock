import { useId } from 'react'
import { cn } from '@/lib/utils'

type Props = {
  label: string
  hint: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

// Un interruptor de 44 px de alto con su explicación debajo del título.
export function SwitchRow({ label, hint, checked, disabled = false, onChange }: Props) {
  const id = useId()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-hint`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 w-full items-center gap-3 rounded-inner text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring disabled:opacity-60"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={`${id}-label`} className="text-body font-[650]">
          {label}
        </span>
        <span id={`${id}-hint`} className="text-label font-normal text-muted-foreground">
          {hint}
        </span>
      </span>
      <span aria-hidden className={cn('relative h-[26px] w-11 shrink-0 rounded-full transition-colors motion-reduce:transition-none', checked ? 'bg-primary' : 'bg-field-border')}>
        <span
          className={cn(
            'absolute top-[3px] size-5 rounded-full transition-[left] motion-reduce:transition-none',
            checked ? 'left-[21px] bg-primary-foreground' : 'left-[3px] bg-card',
          )}
        />
      </span>
    </button>
  )
}

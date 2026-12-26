import { useRef } from 'react'
import { flushSync } from 'react-dom'
import { ChoiceInput } from '@/components/ChoiceInput'
import { Input } from '@/components/ui/input'
import type { FoodDraft } from '@/lib/foods'
import { openExpires } from '@/lib/foodSettingsSummary'

type OpenExpiryFieldProps = {
  draft: FoodDraft
  onChange: (change: Partial<FoodDraft>) => void
  errorId?: string
}

// «¿Caduca una vez abierto?» y sus días en la misma fila: al marcar no se mueve nada de sitio.
export function OpenExpiryField({ draft, onChange, errorId }: OpenExpiryFieldProps) {
  const checked = openExpires(draft)
  const input = useRef<HTMLInputElement>(null)

  function toggle(next: boolean) {
    flushSync(() => onChange({ openExpires: next, openDaysTouched: true, ...(next ? {} : { openDays: '' }) }))
    if (next) input.current?.focus()
  }

  return (
    <div className="flex min-h-15 items-center gap-2 rounded-card bg-card py-2 pr-2 pl-3.5 shadow-recipiente dark:ring-1 dark:ring-border">
      <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5">
        <ChoiceInput type="checkbox" checked={checked} onChange={(event) => toggle(event.target.checked)} />
        <span className="text-body font-[650]">¿Caduca una vez abierto?</span>
      </label>
      {checked && (
        <div className="relative w-21 shrink-0">
          <Input
            ref={input}
            aria-label="Días que dura abierto"
            aria-invalid={errorId ? true : undefined}
            aria-describedby={errorId}
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            className="pr-11 text-right tabular-nums"
            value={draft.openDays}
            onChange={(event) => onChange({ openDays: event.target.value, openDaysTouched: true, openExpires: true })}
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-label font-normal text-muted-foreground" aria-hidden>
            {draft.openDays.trim() === '1' ? 'día' : 'días'}
          </span>
        </div>
      )}
    </div>
  )
}

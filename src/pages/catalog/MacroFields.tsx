import { useId } from 'react'
import { Input } from '@/components/ui/input'
import type { FoodDraft, FoodField } from '@/lib/foods'

const MACROS = [
  { field: 'kcal', label: 'Kcal', unit: '' },
  { field: 'protein', label: 'Proteína', unit: ' en gramos' },
  { field: 'carbs', label: 'Hidratos', unit: ' en gramos' },
  { field: 'fat', label: 'Grasa', unit: ' en gramos' },
] as const

type MacroFieldsProps = {
  draft: FoodDraft
  onChange: (change: Partial<FoodDraft>) => void
  invalid: (field: FoodField) => string | undefined
}

// Los cuatro macros en una fila: cada cifra grande es su propio campo, venga de donde venga.
export function MacroFields({ draft, onChange, invalid }: MacroFieldsProps) {
  const id = useId()
  return (
    <div className="grid grid-cols-4 gap-1.5 rounded-inner bg-secondary p-2">
      {MACROS.map(({ field, label, unit }) => {
        const errorId = invalid(field)
        return (
          <label key={field} htmlFor={`${id}-${field}`} className="flex min-w-0 cursor-text flex-col gap-1 text-center">
            <span className="text-label font-normal text-muted-foreground">
              {label}
              <span className="sr-only">{unit}</span>
            </span>
            <Input
              id={`${id}-${field}`}
              inputMode="decimal"
              autoComplete="off"
              className="px-0.5 text-center text-[17px] font-bold tabular-nums"
              aria-invalid={errorId ? true : undefined}
              aria-describedby={errorId}
              value={draft[field]}
              onChange={(event) => onChange({ [field]: event.target.value })}
            />
          </label>
        )
      })}
    </div>
  )
}

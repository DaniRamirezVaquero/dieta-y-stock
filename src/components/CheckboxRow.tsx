import type { ComponentProps } from 'react'
import { ChoiceInput } from '@/components/ChoiceInput'

type CheckboxRowProps = {
  label: string
  // Segunda línea, en gris: lo que hay detrás de la etiqueta.
  detail?: string
  checked: boolean
  onChange: (checked: boolean) => void
} & Omit<ComponentProps<'input'>, 'type' | 'checked' | 'onChange'>

export function CheckboxRow({ label, detail, checked, onChange, ...inputProps }: CheckboxRowProps) {
  return (
    <label className="flex min-h-12 items-center gap-3">
      <ChoiceInput type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} {...inputProps} />
      <span className="flex min-w-0 flex-col break-words">
        <span className="text-body tabular-nums">{label}</span>{' '}
        {detail && <span className="text-label font-normal text-muted-foreground tabular-nums">{detail}</span>}
      </span>
    </label>
  )
}

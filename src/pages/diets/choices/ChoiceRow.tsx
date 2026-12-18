import { ChoiceInput } from '@/components/ChoiceInput'
import { Badge } from '@/components/ui/badge'

type ChoiceRowProps = {
  type: 'checkbox' | 'radio'
  name?: string
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  description?: string | null
  // Propia de la casa (no de la dieta): lleva la etiqueta «Propia».
  own?: boolean
}

// Una opción con su casilla o su radio: toda la fila (≥ 44 px) es la zona táctil.
export function ChoiceRow({ type, name, checked, onChange, label, description, own }: ChoiceRowProps) {
  return (
    <label className="flex min-h-11 items-start gap-3 py-2">
      <ChoiceInput
        type={type}
        name={name}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5"
      />
      <span className="flex min-w-0 flex-col">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 text-body font-[650] break-words tabular-nums">{label}</span>
          {own && <Badge>Propia</Badge>}
        </span>
        {description && <span className="text-label font-normal text-muted-foreground">{description}</span>}
      </span>
    </label>
  )
}

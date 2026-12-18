import type { ReactNode } from 'react'
import { QuantityField } from '@/components/QuantityField'
import type { UnitChoice } from '@/lib/amountUnits'

type AmountWithUnitProps = {
  label: string
  value: string
  onChange: (value: string) => void
  unit: UnitChoice
  units: readonly UnitChoice[]
  onUnitChange?: (key: string) => void
  // Botones − y + pegados al campo.
  before?: ReactNode
  after?: ReactNode
  errorId?: string
  disabled?: boolean
}

// Cantidad con su unidad para formularios a ancho completo: etiqueta, cifra y chip de unidad (que abre la hoja) y,
// fuera de gramos, la equivalencia. Con una sola unidad el chip es texto fijo y la unidad va en el nombre del campo;
// con una sin gramos («A ojo») no hay nada que escribir.
export function AmountWithUnit({ label, value, onChange, unit, units, onUnitChange, before, after, errorId, disabled }: AmountWithUnitProps) {
  return (
    <QuantityField
      wide
      label={label}
      value={value}
      onChange={onChange}
      unit={unit}
      units={units}
      onUnitChange={onUnitChange}
      before={before}
      after={after}
      invalid={errorId !== undefined}
      describedBy={errorId}
      disabled={disabled}
    />
  )
}

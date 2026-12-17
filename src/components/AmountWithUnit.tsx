import type { ReactNode } from 'react'
import { Field } from '@/components/Field'
import { NativeSelect } from '@/components/NativeSelect'
import { GRAMS_UNIT, toGrams, type UnitChoice } from '@/lib/amountUnits'
import { parseAmount } from '@/lib/fractions'
import { formatNumber } from '@/lib/nutrition'

const gramsFormat = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2, useGrouping: 'always' })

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

// Las opciones del desplegable de unidad: cada unidad casera con lo que pesa.
export const unitOptions = (units: readonly UnitChoice[]) =>
  units.map((option) => ({
    value: option.key,
    label: option.grams === null || option.key === GRAMS_UNIT.key ? option.label : `${option.label} (${formatNumber(option.grams)} g)`,
  }))

// Cantidad con su unidad: campo, desplegable «Unidad» y, fuera de gramos, la equivalencia. Con una sola unidad no hay
// desplegable y la unidad va en la etiqueta; con una sin gramos («A ojo») no hay nada que escribir.
export function AmountWithUnit({ label, value, onChange, unit, units, onUnitChange, before, after, errorId, disabled }: AmountWithUnitProps) {
  const hasSelect = units.length > 1
  const amount = parseAmount(value)
  const options = unitOptions(units)
  const select = hasSelect && (
    <NativeSelect
      label="Unidad"
      value={unit.key}
      onChange={(key) => onUnitChange?.(key)}
      options={options}
      disabled={disabled}
      shownText={unit.label}
    />
  )
  if (unit.grams === null) return <div className="min-w-0 flex-1">{select}</div>

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex items-end gap-2">
        {before}
        <div className="min-w-0 flex-1">
          <Field
            label={hasSelect ? label : `${label} (${unit.label})`}
            value={value}
            inputMode="decimal"
            autoComplete="off"
            className={before || after ? 'text-center tabular-nums' : 'tabular-nums'}
            errorId={errorId}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
        {after}
        {select && <div className={`w-[136px] shrink-0 ${before || after ? 'max-[389px]:w-28' : ''}`}>{select}</div>}
      </div>
      {hasSelect && unit.key !== GRAMS_UNIT.key && amount !== null && (
        <p className="text-label font-normal tabular-nums text-muted-foreground">= {gramsFormat.format(toGrams(amount, { ...unit, grams: unit.grams }))} g</p>
      )}
    </div>
  )
}

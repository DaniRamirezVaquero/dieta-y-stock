import { unitOptions } from '@/components/AmountWithUnit'
import { NativeSelect } from '@/components/NativeSelect'
import { GRAMS_UNIT } from '@/lib/amountUnits'
import { formatDecimal } from '@/lib/decimal'
import type { ShownUnit } from './useShownUnit'

type Props = {
  shown: ShownUnit
  // De qué fila es, para el lector de pantalla.
  label: string
  // Id de la equivalencia en gramos, para enlazarla desde el campo.
  gramsId: string
}

// Debajo del campo de cantidad: el selector de unidad (gramos y las caseras del alimento) y la equivalencia en gramos.
export function UnitPicker({ shown, label, gramsId }: Props) {
  const inGrams = shown.unit.key === GRAMS_UNIT.key
  return (
    <div className="flex w-[124px] flex-col items-end gap-0.5">
      <NativeSelect
        label={`Unidad de ${label}`}
        hideLabel
        value={shown.unit.key}
        onChange={shown.onUnit}
        options={unitOptions(shown.units)}
        shownText={shown.unit.label}
      />
      {!inGrams && shown.grams !== null && (
        <span id={gramsId} className="text-label font-normal tabular-nums text-muted-foreground">
          = {formatDecimal(shown.grams)} g
        </span>
      )}
    </div>
  )
}

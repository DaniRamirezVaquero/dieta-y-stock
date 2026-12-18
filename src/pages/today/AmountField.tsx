import type { Ref } from 'react'
import { QuantityField } from '@/components/QuantityField'
import { GRAMS_UNIT, type UnitChoice } from '@/lib/amountUnits'
import type { ShownUnit } from './useShownUnit'

type Props = {
  // Con selector (`hasSelect`) la cantidad se escribe en la unidad elegida; sin él, en `fixed`.
  shown: ShownUnit
  // La unidad fija sin selector: lo que se ve en el chip («g», «rebanada»…); `grams` null = ni raciones ni unidades pesadas.
  fixed: { label: string; grams: number | null }
  // El texto de la fila cuando no hay selector.
  text: string
  onText: (text: string) => void
  // De qué fila es, para el lector de pantalla y la hoja.
  label: string
  foodName?: string
  invalid?: boolean
  // Ids de lo que describe el campo (nota, aviso, error), sin la equivalencia, que el campo lleva él.
  describedBy?: string
  id?: string
  ref?: Ref<HTMLInputElement>
  selectOnFocus?: boolean
  className?: string
}

// El campo de cantidad de una fila: cifra y unidad en un solo campo de 150 px (`QuantityField`), con la equivalencia en
// gramos debajo cuando la unidad no es gramos.
export function AmountField({ shown, fixed, text, onText, label, foodName, invalid, describedBy, id, ref, selectOnFocus, className }: Props) {
  const only: UnitChoice = fixed.label === 'g' && fixed.grams === 1 ? GRAMS_UNIT : { key: `fixed:${fixed.label}`, label: fixed.label, grams: fixed.grams }
  return (
    <QuantityField
      ref={ref}
      id={id}
      className={className}
      inputLabel={label}
      foodName={foodName ?? label}
      invalid={invalid}
      describedBy={describedBy}
      selectOnFocus={selectOnFocus}
      hideAmount={false}
      unit={shown.hasSelect ? shown.unit : only}
      units={shown.hasSelect ? shown.units : [only]}
      onUnitChange={shown.onUnit}
      value={shown.hasSelect ? shown.value : text}
      onChange={shown.hasSelect ? shown.onChange : onText}
      grams={shown.hasSelect || fixed.grams !== null ? shown.grams : null}
    />
  )
}

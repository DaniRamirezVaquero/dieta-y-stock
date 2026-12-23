import { parseAmount } from '@/lib/fractions'
import type { UnitChoice } from '@/lib/amountUnits'
import type { Food } from '@/lib/foods'
import type { FoodDraft } from '@/lib/foods'
import { parseDecimal } from '@/lib/nutrition'
import { amountUnits, extraGrams } from '@/lib/shoppingExtras'

// La cantidad que se apunta a la compra al crear un alimento (#147). `unit` es el nombre elegido ('' = la propuesta).
export type NewFoodAmount = { text: string; unit: string }

export const EMPTY_AMOUNT: NewFoodAmount = { text: '1', unit: '' }

// Las unidades que el alimento tendrá al guardarse, sacadas de la ficha aún sin guardar.
export function draftUnits(draft: FoodDraft): UnitChoice[] {
  const units = draft.units.flatMap((unit) => {
    const grams = parseDecimal(unit.grams)
    const name = unit.name.trim()
    return name !== '' && grams !== null && grams > 0 ? [{ id: unit.key, name, grams }] : []
  })
  const same = (name: string) => name.toLocaleLowerCase('es') === draft.purchaseUnit.trim().toLocaleLowerCase('es')
  return amountUnits({
    units,
    purchaseUnitId: units.find((unit) => same(unit.name))?.id ?? null,
    portionUnitId: null,
    purchaseStepG: parseDecimal(draft.purchaseStepG),
    mercadonaProduct: draft.mercadonaProduct,
  } as unknown as Food)
}

// La elegida; sin elegir, la primera. Si lo único son gramos, «A ojo»: así no hay que escribir nada para guardar.
export function chosenUnit(units: UnitChoice[], name: string): UnitChoice {
  const chosen = units.find((unit) => unit.label === name)
  if (chosen) return chosen
  return units[0].key === 'g' ? units[units.length - 1] : units[0]
}

export function newFoodGrams(draft: FoodDraft, amount: NewFoodAmount): { grams: number | null | 'invalid'; label: string } {
  const unit = chosenUnit(draftUnits(draft), amount.unit)
  const grams = extraGrams(unit.grams === null ? null : parseAmount(amount.text), unit)
  return { grams, label: unit.grams === null ? 'a ojo' : `${amount.text.trim()} ${unit.label}` }
}

import type { Food } from '@/lib/foods'
import { formatQuarter, parseAmount } from '@/lib/fractions'
import { formatNumber } from '@/lib/nutrition'
import { foodPack } from '@/lib/foodPack'

export type AmountUnit = { key: string; label: string; grams: number }
// Lo que puede salir en el desplegable: además de una unidad, una opción sin gramos («A ojo»).
export type UnitChoice = { key: string; label: string; grams: number | null }
export const GRAMS_UNIT: AmountUnit = { key: 'g', label: 'g', grams: 1 }
// Las raciones de un plato no pesan nada conocido: su `grams` 1 solo evita convertir y no se enseña en gramos.
export const SERVINGS_UNIT: AmountUnit = { key: 'servings', label: 'raciones', grams: 1 }

const sameName = (name: string) => name.toLocaleLowerCase('es')

// La unidad que se llama así (sin distinguir mayúsculas); si no hay, gramos.
export function unitNamed(units: readonly AmountUnit[], name: string | undefined): AmountUnit {
  return units.find((unit) => name !== undefined && sameName(unit.label) === sameName(name)) ?? GRAMS_UNIT
}

// Unidad de compra o, sin ella, el envase del producto.
function purchaseOf(food: Food): AmountUnit | undefined {
  const unit = food.units.find((candidate) => candidate.id === food.purchaseUnitId)
  if (unit) return { key: unit.id, label: unit.name, grams: unit.grams }
  const pack = foodPack(food)
  return pack ? { key: `pack:${pack.name}`, label: pack.name, grams: pack.grams } : undefined
}

// La propuesta primero (ración y, si no, compra; con 'purchase', al revés), luego las demás y gramos al final.

export function foodAmountUnits(food: Food | undefined, prefer: 'portion' | 'purchase' = 'portion'): AmountUnit[] {
  if (!food) return [GRAMS_UNIT]
  const toUnit = (unit: Food['units'][number]) => ({ key: unit.id, label: unit.name, grams: unit.grams })
  const portionUnit = food.units.find((unit) => unit.id === food.portionUnitId)
  const portion = portionUnit ? toUnit(portionUnit) : undefined
  const purchase = purchaseOf(food)
  const proposal = prefer === 'portion' ? (portion ?? purchase) : (purchase ?? portion)
  const candidates = [...(proposal ? [proposal] : []), ...food.units.map(toUnit), ...(purchase ? [purchase] : []), GRAMS_UNIT]
  const names = candidates.map((unit) => sameName(unit.label))
  return candidates.filter((_, index) => names.indexOf(names[index]) === index)
}

export function toGrams(amount: number, unit: AmountUnit): number {
  return Math.round(amount * unit.grams * 100) / 100
}

export function convertText(text: string, from: AmountUnit, to: AmountUnit): string {
  const parsed = parseAmount(text)
  if (parsed === null) return text
  return formatNumber(toGrams(parsed, from) / to.grams, 2)
}

export function amountFieldText(amount: number, unit: AmountUnit): string {
  return (unit.key === GRAMS_UNIT.key ? null : formatQuarter(amount)) ?? formatNumber(amount, 2)
}

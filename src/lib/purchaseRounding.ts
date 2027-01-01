import type { Food } from '@/lib/foods'
import { productGrams, purchaseUnitName } from '@/lib/mercadonaFormat'
import { formatNumber } from '@/lib/nutrition'
import { pluralizeUnit } from '@/lib/text'

// Múltiplo de compra (g) si el alimento no tiene formato propio ni unidad de ración: el mismo en todas las tiendas
// (#309: de 10 en 10 g no se puede comprar).
export const DEFAULT_PURCHASE_STEP_G = 100
// Contra el ruido de coma flotante al dividir (300,0000001 / 100 no debe saltar a 4).
const EPSILON = 1e-6
// Desde aquí la cantidad se enseña en kg.
const KG_THRESHOLD_G = 1000

export type PurchaseFormat = { kind: 'unit'; grams: number; name: string } | { kind: 'step'; stepG: number }
export type PurchaseAmount = { grams: number; units: number | null; unitName: string | null }

const unitOf = (food: Food, unitId: string | null): PurchaseFormat | null => {
  const unit = unitId === null ? undefined : food.units.find((candidate) => candidate.id === unitId)
  return unit ? { kind: 'unit', grams: unit.grams, name: unit.name } : null
}

// Manda el formato del alimento (unidad o paso de compra); si no, el envase del producto de Mercadona vinculado
// (si tiene peso); si no, la unidad de ración en frutería, Mercadona y Otra; y si no, el paso por defecto. La carnicería usa el envase de su producto vinculado, pero nunca la unidad de ración: sin ellos, a peso.
// Si el nombre del envase ya es una unidad del alimento con otros gramos, se llama «{nombre} de {gramos} g».
export function purchaseFormat(food: Food): PurchaseFormat {
  const own = unitOf(food, food.purchaseUnitId)
  if (own) return own
  if (food.purchaseStepG !== null) return { kind: 'step', stepG: food.purchaseStepG }
  const product = food.mercadonaProduct
  const packGrams = product ? productGrams(product) : null
  if (product && packGrams !== null && packGrams > 0) {
    const base = purchaseUnitName(product)
    const clash = food.units.some((unit) => unit.name.toLowerCase() === base.toLowerCase() && unit.grams !== packGrams)
    return { kind: 'unit', grams: packGrams, name: clash ? `${base} de ${formatNumber(packGrams, 2)} g` : base }
  }
  const portion = food.store === 'butcher' ? null : unitOf(food, food.portionUnitId)
  return portion ?? { kind: 'step', stepG: DEFAULT_PURCHASE_STEP_G }
}

const ceilTo = (value: number, size: number): number => Math.ceil(value / size - EPSILON)
// Dos decimales, como guarda la base de datos, siempre hacia arriba: lo que se compra nunca queda por
// debajo de lo que falta (una unidad de 33,334 g no puede dar 100 g para cubrir 100,002).
const roundGrams = (grams: number): number => Math.ceil(grams * 100 - EPSILON) / 100

// Se pide por el paso por defecto: ni formato ni paso propios, ni producto con peso (#309: se pregunta cuánto trae).
export function usesDefaultStep(food: Food): boolean {
  return food.purchaseStepG === null && purchaseFormat(food).kind === 'step'
}

// Lo que hay que comprar para cubrir `grams`: siempre hacia arriba, a unidades enteras o al múltiplo del paso.
export function roundPurchase(grams: number, food: Food): PurchaseAmount {
  const format = purchaseFormat(food)
  const isUnit = format.kind === 'unit'
  if (grams <= 0) return { grams: 0, units: isUnit ? 0 : null, unitName: isUnit ? format.name : null }
  if (format.kind === 'unit') {
    const units = ceilTo(grams, format.grams)
    return { grams: roundGrams(units * format.grams), units, unitName: format.name }
  }
  return { grams: roundGrams(ceilTo(grams, format.stepG) * format.stepG), units: null, unitName: null }
}

// El número y su unidad por separado (la fila de la compra los apila): «2» + «latas», «500» + «g», «1,2» + «kg».
export function purchaseAmountParts(amount: PurchaseAmount): { value: string; unit: string } {
  if (amount.units !== null && amount.unitName !== null) {
    const [value, ...unit] = pluralizeUnit(amount.units, amount.unitName).split(' ')
    return { value, unit: unit.join(' ') }
  }
  if (amount.grams >= KG_THRESHOLD_G) return { value: formatNumber(amount.grams / KG_THRESHOLD_G), unit: 'kg' }
  return { value: formatNumber(amount.grams, 2), unit: 'g' }
}

// «2 latas», «500 g», «1,2 kg».
export function purchaseAmountText(amount: PurchaseAmount): string {
  const { value, unit } = purchaseAmountParts(amount)
  return `${value} ${unit}`
}

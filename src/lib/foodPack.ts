import type { Food } from '@/lib/foods'
import { productGrams, purchaseUnitName } from '@/lib/mercadonaFormat'

export type Pack = { grams: number; name: string }

// Misma prioridad que private.food_pack: unidad propia y, si no hay paso de compra, envase de Mercadona con peso.
export function foodPack(food: Food | undefined): Pack | null {
  if (!food || food.purchaseStepG !== null) return null
  if (food.purchaseUnitId !== null) {
    const unit = food.units.find((candidate) => candidate.id === food.purchaseUnitId)
    return unit ? { grams: unit.grams, name: unit.name } : null
  }
  const product = food.mercadonaProduct
  const grams = product ? productGrams(product) : null
  return product && grams !== null ? { grams, name: purchaseUnitName(product) } : null
}

// Bug 49 B: lo que se abre al gastar de un lote cerrado. Con unidad suelta (la lata del pack) es esa unidad; sin ella,
// el envase entero. Espejo de la unidad que usan private.consume_food y private.open_stock_item.
export function foodOpenGrams(food: Food | undefined): number | undefined {
  const unit = food?.openUnitId ? food.units.find((candidate) => candidate.id === food.openUnitId) : undefined
  return unit?.grams ?? foodPack(food)?.grams
}

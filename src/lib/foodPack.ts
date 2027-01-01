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

const PIECE_UNIT = /^(ud|uds|unidad|pieza)\b/i

// Sin la marca, lo dice el formato: al peso o por piezas y sin caducidad al abrirlo, no hay envase que abrir.
export function looseByFormat(format: { expires: boolean; openUnit: boolean; byWeight: boolean; unitName: string | undefined }): boolean {
  if (format.expires || format.openUnit) return false
  return format.byWeight || (format.unitName !== undefined && PIECE_UNIT.test(format.unitName))
}

// No hay envase que abrir: manda `opens` y, sin marca, el formato. Espejo de private.food_is_loose.
export function isLooseFood(food: Food | undefined): boolean {
  if (!food) return false
  if (typeof food.opens === 'boolean') return !food.opens
  return looseByFormat({
    // En «hay / no hay» los días son «Dura en casa» (#280), no dicen nada de abrir.
    expires: food.stockMode !== 'presence' && food.openDays !== null,
    openUnit: Boolean(food.openUnitId),
    byWeight: food.purchaseUnitId === null && food.purchaseStepG !== null,
    unitName: food.units.find((candidate) => candidate.id === food.purchaseUnitId)?.name,
  })
}

// Lo que se cuenta como «uno» de lo que va por envases: la unidad suelta del multipack (la lata) y, sin ella, el envase.
// Espejo del «Se acabó» de private.confirm_meal_core.
export function countingPack(food: Food | undefined): Pack | null {
  const inner = food?.openUnitId ? food.units.find((candidate) => candidate.id === food.openUnitId) : undefined
  return inner ? { grams: inner.grams, name: inner.name } : foodPack(food)
}

// Bug 49 B: lo que se abre al gastar de un lote cerrado. Con unidad suelta (la lata del pack) es esa unidad; sin ella,
// el envase entero. Espejo de la unidad que usan private.consume_food,
// private.open_stock_item y public.use_stock_item.
export function foodOpenGrams(food: Food | undefined): number | undefined {
  if (isLooseFood(food)) return undefined
  const unit = food?.openUnitId ? food.units.find((candidate) => candidate.id === food.openUnitId) : undefined
  return unit?.grams ?? foodPack(food)?.grams
}

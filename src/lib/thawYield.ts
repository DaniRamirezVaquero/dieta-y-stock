import type { MercadonaProduct } from '@/lib/mercadonaFormat'

const FROZEN_NAME = /congelad/i

type YieldSource = { thawYield?: number | null; mercadonaProduct: MercadonaProduct | null }

// Fracción útil al descongelar (0,72: de 500 g congelados salen 360 g), o null si el alimento pesa igual. Manda lo que
// rellena la casa; si no, un producto de Mercadona congelado que trae el peso total y el escurrido. Los tarros
// («escurrido» del líquido) no cuentan: el nombre del producto tiene que decir que es congelado.
export function thawYieldOf(food: YieldSource | undefined): number | null {
  if (!food) return null
  if (food.thawYield != null) return food.thawYield
  const product = food.mercadonaProduct
  if (!product || !FROZEN_NAME.test(product.name)) return null
  const { unitSize, drainedWeight } = product
  if (unitSize === null || drainedWeight === null || drainedWeight <= 0 || drainedWeight >= unitSize) return null
  return drainedWeight / unitSize
}

// Gramos que pesan congelados para obtener esos gramos útiles, redondeados al gramo.
export const frozenFromUseful = (useful: number, yieldRatio: number): number => Math.round(useful / yieldRatio)

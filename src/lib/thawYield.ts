import type { StorageLocation } from '@/lib/catalogLabels'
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

// Al volver a congelar hay que preguntar si se descongeló del todo (mejora 88): solo de nevera a congelador, en
// alimentos con rendimiento y en envases que aún no estén marcados.
export function asksIfThawed(
  item: { location: StorageLocation; refrozen?: boolean },
  food: YieldSource | undefined,
  to: StorageLocation,
): boolean {
  return item.location === 'fridge' && to === 'freezer' && !item.refrozen && thawYieldOf(food) !== null
}

export type MoveWarning = 'pantry' | 'refreeze'

// Sitios que no convienen (#313): a la despensa algo descongelado, del congelador o un plato hecho; y volver a
// congelar lo descongelado. Lo que se usa sin descongelar (el pan) no avisa al salir del congelador.
export function moveWarning(
  item: { location: StorageLocation; dishId: string | null; thawedOn?: string },
  food: { thawNeeded: boolean } | undefined,
  to: StorageLocation,
): MoveWarning | null {
  if (to === item.location) return null
  if (to === 'freezer') return item.thawedOn ? 'refreeze' : null
  if (to !== 'pantry') return null
  const fromFreezer = item.location === 'freezer' && food?.thawNeeded !== false
  return item.thawedOn || item.dishId !== null || fromFreezer ? 'pantry' : null
}

// Fracción útil de lo que de verdad se saca: los envases recongelados rinden el 100 %.
export function yieldOfParts(parts: ReadonlyArray<{ grams: number; refrozen?: boolean }>, yieldRatio: number): number {
  const useful = parts.reduce((sum, part) => sum + part.grams, 0)
  const frozen = parts.reduce((sum, part) => sum + part.grams / (part.refrozen ? 1 : yieldRatio), 0)
  return frozen > 0 ? useful / frozen : yieldRatio
}

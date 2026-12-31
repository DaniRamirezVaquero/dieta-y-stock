import { foodPack, type Pack } from '@/lib/foodPack'
import type { Food } from '@/lib/foods'
import type { StockItem } from '@/lib/stock'

export type PartSetup = { pack: Pack | null; initial: number; max: number }

// `override` es el paquete de una fila de varios envases iguales (#362).
export function partSetup(item: StockItem, food: Food | undefined, override?: Pack): PartSetup | null {
  if (item.dishId !== null || item.quantity <= 1) return null
  const pack = override ?? foodPack(food)
  const packs = pack ? Math.floor((item.quantity + 0.5) / pack.grams) : 0
  return pack && packs >= 2
    ? { pack, initial: 1, max: packs }
    : { pack: null, initial: Math.round(item.quantity / 2), max: item.quantity }
}

export function partGrams(count: number, setup: PartSetup, item: StockItem): number {
  if (!setup.pack) return count
  const maxCount = Math.floor((item.quantity + 0.5) / setup.pack.grams)
  return count >= maxCount ? item.quantity : count * setup.pack.grams
}

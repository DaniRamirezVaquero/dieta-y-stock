import type { Pack } from '@/lib/foodPack'
import { countingPack } from '@/lib/foodPack'
import type { Food } from '@/lib/foods'
import { roundToQuarter } from '@/lib/fractions'
import { formatNumber } from '@/lib/nutrition'
import type { StockItem } from '@/lib/stock'
import { pluralizeUnit } from '@/lib/text'

const PACK_TOLERANCE = 0.005

// Envases restantes con el formato de compra del alimento.
export function packCountText(item: StockItem, food: Food | undefined): string | null {
  if (!food || food.stockMode !== 'by_pack' || item.dishId !== null) return null
  const pack = countingPack(food)
  if (!pack || pack.grams <= 0) return null
  const exactCount = item.quantity / pack.grams
  const count = roundToQuarter(exactCount)
  if (count === 0) return null
  return `${Math.abs(exactCount - count) < PACK_TOLERANCE ? '' : '~'}${pluralizeUnit(count, pack.name)}`
}

// Resumen de lo que se añadirá al stock al dar de alta los envases.
export function packEntryText(count: number, pack: Pack): string | null {
  if (!Number.isFinite(count) || count <= 0) return null
  return `${pluralizeUnit(count, pack.name)} = ${formatNumber(count * pack.grams)} g`
}

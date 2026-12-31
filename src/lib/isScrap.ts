import { foodPack } from '@/lib/foodPack'
import { isCountableUnitName } from '@/lib/foodUnitsPreset'
import type { Food } from '@/lib/foods'

// Puro y sin Supabase: lo usan también la propuesta de salida y los formularios.
// Issue 420. Un resto: queda tan poco de un envase que casi seguro se comió o se tiró. Como mucho esta parte de lo que
// se gastó o se sacó de él. El mismo ¼ está en `public.stock_scraps` (20270212120000_stock_scraps.sql).
export const SCRAP_SHARE = 0.25
const MIN_GRAMS = 0.5
// Holgura al comprobar si lo que queda son unidades enteras (15,6 g de un quesito de 15,63 g).
const UNIT_TOLERANCE = 0.03

// Una lata, un yogur o un quesito que sobran sí se guardan: no son un resto.
function isWholeUnits(grams: number, food: Food | undefined): boolean {
  if (!food) return false
  const units = food.units.filter(
    (unit) => unit.id === food.openUnitId || unit.id === food.purchaseUnitId || isCountableUnitName(unit.name),
  )
  const sizes = [...units.map((unit) => unit.grams), foodPack(food)?.grams ?? 0].filter((size) => size > 0)
  return sizes.some((size) => {
    const count = Math.round(grams / size)
    return count >= 1 && Math.abs(grams - count * size) <= size * UNIT_TOLERANCE
  })
}

// ¿Merece la pregunta lo que queda (`left`) tras gastar o sacar `taken`? Solo alimentos que se pesan.
export function isScrap(left: number, taken: number, food: Food | undefined): boolean {
  if (food && food.stockMode !== 'weighed') return false
  return left > MIN_GRAMS && left <= SCRAP_SHARE * taken && !isWholeUnits(left, food)
}

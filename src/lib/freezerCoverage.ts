import type { StockItem } from '@/lib/stock'
import { PACK_TOLERANCE_G } from '@/lib/thawAmount'

export type CoverageTarget = { foodId: string } | { dishId: string }
export type FreezerCoverage = {
  // Lo que hay en nevera y despensa: gramos de un alimento o raciones de un plato.
  outside: number
  // Lo que habría que sacar del congelador para llegar a lo necesario; 0 si ya cubre o no se sabe cuánto hace falta.
  missing: number
  covers: boolean
}

// ¿Basta lo que hay fuera del congelador para `needed`? Sin cantidad conocida (null) basta con que haya algo; sin nada
// fuera no cubre nunca, aunque ya no haga falta nada. La misma regla en SQL: private.freezer_missing.
export function coverageOutsideFreezer(stock: StockItem[], target: CoverageTarget, needed: number | null): FreezerCoverage {
  const matches = (item: StockItem) => ('dishId' in target ? item.dishId === target.dishId : item.foodId === target.foodId)
  const outside = stock
    .filter((item) => matches(item) && item.location !== 'freezer')
    .reduce((sum, item) => sum + item.quantity, 0)
  // La holgura es de gramos (pesos de envase); las raciones se cuentan exactas.
  const tolerance = 'dishId' in target ? 0 : PACK_TOLERANCE_G
  const covers = outside > 0 && (needed === null || outside >= needed - tolerance)
  return { outside, missing: covers || needed === null ? 0 : needed - outside, covers }
}

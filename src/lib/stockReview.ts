import type { StorageLocation } from '@/lib/catalogLabels'
import type { Food } from '@/lib/foods'
import type { StockItem } from '@/lib/stock'
import { displayUnit, type StockSections } from '@/lib/stockView'

export const REVIEW_FALLBACK_STEP_G = 50
const MAX_GRAMS = 100000
const MAX_SERVINGS = 100
const DECIMALS = 100
const EPSILON = 1e-6
const COLLATOR = new Intl.Collator('es')

export type ReviewFilter = StorageLocation | 'all'
export type ReviewChange = { itemId: string; quantity: number; reason: 'consume' | 'adjust' }

const round2 = (value: number) => Math.round(value * DECIMALS) / DECIMALS

// Cuánto mueve cada −/+: 1 ración (plato), la unidad de ración o de compra, el múltiplo de compra o 50 g.
// null = la fila no tiene −/+ y solo admite «Se acabó» (el alimento ya no existe en el catálogo o se usa a ojo por
// envase, así que lo que queda no se cuenta).
export function reviewStep(item: StockItem, food: Food | undefined): number | null {
  if (item.dishId !== null) return 1
  if (!food || food.stockMode === 'by_pack') return null
  const unit = displayUnit(food)
  if (unit && unit.grams > 0) return unit.grams
  return food.purchaseStepG && food.purchaseStepG > 0 ? food.purchaseStepG : REVIEW_FALLBACK_STEP_G
}

// Siguiente múltiplo del paso hacia abajo o hacia arriba (2,5 latas → 2 o 3), entre 0 y el máximo.
export function stepQuantity(current: number, step: number, direction: -1 | 1, isDish: boolean): number {
  const count = current / step
  const whole = Math.abs(count - Math.round(count)) < EPSILON
  const target =
    direction === -1 ? (whole ? Math.round(count) - 1 : Math.floor(count)) : whole ? Math.round(count) + 1 : Math.ceil(count)
  const max = isDish ? MAX_SERVINGS : MAX_GRAMS
  return Math.min(max, Math.max(0, round2(target * step)))
}

// Borrador (envase → cantidad nueva) a lo que hay que guardar: bajar = consumido, subir = ajuste; los iguales no.
export function reviewChanges(items: StockItem[], draft: ReadonlyMap<string, number>): ReviewChange[] {
  return items.flatMap((item) => {
    const quantity = draft.get(item.id)
    if (quantity === undefined) return []
    const next = round2(quantity)
    const diff = round2(next - item.quantity)
    if (diff === 0) return []
    return [{ itemId: item.id, quantity: next, reason: diff < 0 ? ('consume' as const) : ('adjust' as const) }]
  })
}

// Lo más probable de estar mal primero: abiertos (los de más tiempo), platos (los más antiguos) y cerrados por nombre.
export function reviewSections(
  items: StockItem[],
  filter: ReviewFilter,
  nameOf: (item: StockItem) => string,
): StockSections {
  const byName = (a: StockItem, b: StockItem) => COLLATOR.compare(nameOf(a), nameOf(b))
  const byDate = (date: (item: StockItem) => string) => (a: StockItem, b: StockItem) =>
    date(a).localeCompare(date(b)) || byName(a, b)
  const here = filter === 'all' ? items : items.filter((item) => item.location === filter)
  return {
    opened: here.filter((item) => item.dishId === null && item.openedOn !== null).sort(byDate((i) => i.openedOn ?? '')),
    prepared: here.filter((item) => item.dishId !== null).sort(byDate((i) => i.createdAt)),
    closed: here.filter((item) => item.dishId === null && item.openedOn === null).sort(byName),
  }
}

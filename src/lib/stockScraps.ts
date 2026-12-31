import type { StorageLocation } from '@/lib/catalogLabels'
import { LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { foodPack } from '@/lib/foodPack'
import { isCountableUnitName } from '@/lib/foodUnitsPreset'
import type { Food } from '@/lib/foods'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// Issue 420. Un resto: queda tan poco de un envase que casi seguro se comió o se tiró. Como mucho esta parte de lo que
// se gastó o se sacó de él. El mismo ¼ está en `public.stock_scraps` (20270211120000_stock_scraps.sql).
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

export type StockScrap = { itemId: string; foodId: string; location: StorageLocation; quantity: number; taken: number; since: string }

export async function fetchStockScraps(householdId: string): Promise<Result<StockScrap[]>> {
  const { data, error } = await supabase.rpc('stock_scraps', { hid: householdId })
  if (error) return failure(LOAD_FAILED)
  return {
    data: data.map((row) => ({
      itemId: row.item_id,
      foodId: row.food_id,
      location: row.location,
      quantity: Number(row.quantity),
      taken: Number(row.taken),
      since: row.since,
    })),
    error: null,
  }
}

// «Sigue ahí»: no se vuelve a preguntar por esos envases, en toda la casa, hasta que cambie su cantidad.
export async function keepStockScraps(householdId: string, itemIds: string[]): Promise<Result<null>> {
  const { error } = await supabase.rpc('keep_stock_scraps', { hid: householdId, items: itemIds })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}

// Una fila de «Restos por revisar»: los restos de un alimento en un mismo sitio.
export type ScrapGroup = { key: string; foodId: string; name: string; location: StorageLocation; grams: number; itemIds: string[]; since: string }

// `pendingToday`: gramos de cada alimento que aún gastarán las comidas de hoy; un resto que cubren tiene dueño.
export function scrapGroups(scraps: StockScrap[], foods: ReadonlyMap<string, Food>, pendingToday: ReadonlyMap<string, number>): ScrapGroup[] {
  const groups = new Map<string, ScrapGroup>()
  for (const scrap of scraps) {
    const food = foods.get(scrap.foodId)
    if (!food || !isScrap(scrap.quantity, scrap.taken, food)) continue
    const key = `${scrap.foodId}|${scrap.location}`
    const group = groups.get(key)
    groups.set(key, {
      key,
      foodId: scrap.foodId,
      name: food.name,
      location: scrap.location,
      grams: Math.round(((group?.grams ?? 0) + scrap.quantity) * 100) / 100,
      itemIds: [...(group?.itemIds ?? []), scrap.itemId],
      since: group && group.since < scrap.since ? group.since : scrap.since,
    })
  }
  return [...groups.values()]
    .filter((group) => group.grams > (pendingToday.get(group.foodId) ?? 0))
    .sort((a, b) => a.since.localeCompare(b.since) || a.name.localeCompare(b.name, 'es'))
}

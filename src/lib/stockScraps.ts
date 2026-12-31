import type { StorageLocation } from '@/lib/catalogLabels'
import { LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { isScrap, SCRAP_SHARE } from '@/lib/isScrap'
import type { Food } from '@/lib/foods'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

export { isScrap, SCRAP_SHARE }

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

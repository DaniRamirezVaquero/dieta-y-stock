import { LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import type { StorageLocation } from '@/lib/catalogLabels'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// Un envase o lote con su cantidad actual: gramos si es un alimento, raciones si es un plato preparado.
export type StockItem = {
  id: string
  foodId: string | null
  dishId: string | null
  location: StorageLocation
  openedOn: string | null
  listWeek: string | null
  createdAt: string
  quantity: number
}

export type StockEntry =
  | {
      kind: 'purchase' | 'entry'
      foodId: string
      quantity: number
      location: StorageLocation
      opened?: boolean
      listWeek?: string
    }
  | { kind: 'cooked'; dishId: string; quantity: number; location: StorageLocation }

// Un envase comprado para una semana de compra (`listWeek`, el lunes). `grams` es lo que queda en casa (lo que
// cuenta como comprado); `touched` indica que ya no es la compra intacta (abierto, gastado o ajustado):
// no se puede deshacer. Cambiarla de sitio (`move`, «Dónde guardar») no cuenta como tocarla.
export type WeekPurchase = {
  itemId: string
  foodId: string
  listWeek: string
  location: StorageLocation
  createdAt: string
  grams: number
  touched: boolean
  // Ya se cambió de sitio alguna vez («Dónde guardar» o desde Stock): no hace falta volver a proponérselo.
  moved: boolean
}

// 'consume' = gasto manual (consumido); 'discard' = tirado; 'adjust' = corrección (sube o baja).
export type StockReason = 'adjust' | 'discard' | 'consume'

const STOCK_COLUMNS = 'id, food_id, dish_id, location, opened_on, list_week, created_at, quantity'

// Lo que la RPC espera: snake_case y solo los campos que aplican a cada tipo de entrada.
function entryPayload(entry: StockEntry) {
  const base = { quantity: entry.quantity, location: entry.location, kind: entry.kind }
  if (entry.kind === 'cooked') return { ...base, dish_id: entry.dishId }
  return {
    ...base,
    food_id: entry.foodId,
    ...(entry.opened ? { opened: true } : {}),
    ...(entry.listWeek ? { list_week: entry.listWeek } : {}),
  }
}

// Solo lo que tiene cantidad: un envase a 0 no aparece en la vista.
export async function fetchStock(householdId: string): Promise<Result<StockItem[]>> {
  const { data, error } = await supabase
    .from('stock_levels')
    .select(STOCK_COLUMNS)
    .eq('household_id', householdId)
    .order('created_at')
  if (error) return failure(LOAD_FAILED)
  return {
    data: data.map((row) => ({
      id: row.id,
      foodId: row.food_id,
      dishId: row.dish_id,
      location: row.location,
      openedOn: row.opened_on,
      listWeek: row.list_week,
      createdAt: row.created_at,
      quantity: Number(row.quantity),
    })),
    error: null,
  }
}

// Envases comprados para esas semanas de compra que aún tienen algo en casa (los vacíos no cuentan).
export async function fetchListPurchases(householdId: string, mondays: string[]): Promise<Result<WeekPurchase[]>> {
  const { data, error } = await supabase
    .from('stock_items')
    .select('id, food_id, list_week, location, created_at, opened_on, stock_movements(kind, delta)')
    .eq('household_id', householdId)
    .in('list_week', mondays)
    .order('created_at')
  if (error) return failure(LOAD_FAILED)
  return {
    data: data.flatMap((row) => {
      if (row.food_id === null || row.list_week === null) return []
      const sum = (movements: typeof row.stock_movements) =>
        Math.round(movements.reduce((total, movement) => total + Number(movement.delta), 0) * 100) / 100
      const grams = sum(row.stock_movements)
      if (grams <= 0) return []
      return [
        {
          itemId: row.id,
          foodId: row.food_id,
          listWeek: row.list_week,
          location: row.location,
          createdAt: row.created_at,
          grams,
          touched: row.opened_on !== null || row.stock_movements.some((movement) => movement.kind !== 'purchase' && movement.kind !== 'move'),
          moved: row.stock_movements.some((movement) => movement.kind === 'move'),
        },
      ]
    }),
    error: null,
  }
}

// Devuelve el id del envase creado.
export async function addStock(householdId: string, entry: StockEntry): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('add_stock', { hid: householdId, entry: entryPayload(entry) })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data, error: null }
}

// Para la lista de la compra (fase 7b): solo vale mientras el envase siga intacto.
export async function undoPurchase(householdId: string, itemId: string): Promise<Result<null>> {
  const { error } = await supabase.rpc('undo_purchase', { hid: householdId, item: itemId })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}

export async function moveStock(householdId: string, itemId: string, to: StorageLocation): Promise<Result<null>> {
  const { error } = await supabase.rpc('move_stock', { hid: householdId, item: itemId, to_location: to })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}

// Mueve `grams` de un envase a otro sitio (lo parte si no es todo). Devuelve el envase que queda en el destino.
export async function moveStockPart(
  householdId: string,
  itemId: string,
  grams: number,
  to: StorageLocation,
): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('move_stock_part', {
    hid: householdId,
    item: itemId,
    quantity: grams,
    to_location: to,
  })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data, error: null }
}

// Devuelve el id del envase abierto: otro nuevo si se ha separado de un lote, el mismo si no.
export async function openStock(householdId: string, itemId: string): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('open_stock', { hid: householdId, item: itemId })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data, error: null }
}

export async function setStockQuantity(
  householdId: string,
  itemId: string,
  quantity: number,
  reason: StockReason,
): Promise<Result<null>> {
  const { error } = await supabase.rpc('set_stock_quantity', { hid: householdId, item: itemId, quantity, reason })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}

// «Usar 200 g de pechuga» fuera del plan: sale primero lo abierto y el congelador, lo último. Devuelve los gramos que
// de verdad salieron (menos de los pedidos si no había tanto).
export async function spendFoodStock(householdId: string, foodId: string, grams: number): Promise<Result<number>> {
  const { data, error } = await supabase.rpc('use_food_stock', { hid: householdId, food: foodId, grams })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: Number(data), error: null }
}

// «Está cerrado»: deshace un envase marcado como abierto por error.
export async function closeStock(householdId: string, itemId: string): Promise<Result<null>> {
  const { error } = await supabase.rpc('close_stock', { hid: householdId, item: itemId })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}

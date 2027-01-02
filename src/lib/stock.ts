import { LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import type { StorageLocation } from '@/lib/catalogLabels'
import type { MealType } from '@/lib/dietLabels'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// Etiqueta de un paquete de la carnicería (fase 54): número único en el congelador de la casa, comida a la que
// pertenece (fecha y tipo) y corte que pide el plato. No se mueve si cambia el plan.
export type PackLabel = { no: number; mealDate: string | null; meal: MealType | null; cut: string | null }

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
  // Solo los paquetes numerados (fase 54); ausente en el resto.
  pack?: PackLabel
  // Descongelado y vuelto a congelar (mejora 88): ya sin glaseado, rinde el 100 %. Ausente en el resto.
  refrozen?: boolean
  // Día en que salió del congelador (#313): tiene fecha para gastarlo. Ausente en el resto.
  thawedOn?: string
}

// Un paquete a crear al entrar un alimento de la carnicería (`add_stock` con `packs`).
// Un paquete sin comida (lo que sobra) viaja sin fecha ni comida.
export type StockPackInput = { grams: number; mealDate: string | null; meal: MealType | null; cut: string | null }

// Dónde se propone guardar un plato preparado.
export const DEFAULT_DISH_LOCATION: StorageLocation = 'fridge'

export type StockEntry =
  | {
      kind: 'purchase' | 'entry'
      foodId: string
      quantity: number
      location: StorageLocation
      opened?: boolean
      listWeek?: string
      // Fase 54: un envase por paquete con su peso exacto y su etiqueta (la suma no pasa de `quantity`).
      packs?: StockPackInput[]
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
  // Desde cuándo lleva abierto, si lo está: lo abierto y caducado no cuenta como comprado que cubre (como en el aviso).
  openedOn: string | null
  thawedOn?: string
  touched: boolean
  // Ya se cambió de sitio alguna vez («Dónde guardar» o desde Stock): no hace falta volver a proponérselo.
  moved: boolean
  // Ya es un paquete numerado de la carnicería (fase 54): no se vuelve a proponer en «Dónde guardar».
  packed?: boolean
  // Resto sin numerar de un reparto en paquetes ya guardado (issue 304): tampoco se vuelve a proponer, aunque
  // sigue contando como comprado de su semana.
  leftover?: boolean
}

// 'consume' = gasto manual (consumido); 'discard' = tirado; 'adjust' = corrección (sube o baja).
export type StockReason = 'adjust' | 'discard' | 'consume'

const STOCK_COLUMNS = 'id, food_id, dish_id, location, opened_on, list_week, created_at, quantity, pack_no, pack_meal_date, pack_meal, pack_cut, refrozen, thawed_on'

// Lo que la RPC espera: snake_case y solo los campos que aplican a cada tipo de entrada.
function entryPayload(entry: StockEntry) {
  const base = { quantity: entry.quantity, location: entry.location, kind: entry.kind }
  if (entry.kind === 'cooked') return { ...base, dish_id: entry.dishId }
  return {
    ...base,
    food_id: entry.foodId,
    ...(entry.opened ? { opened: true } : {}),
    ...(entry.listWeek ? { list_week: entry.listWeek } : {}),
    ...(entry.packs
      ? { packs: entry.packs.map((pack) => ({ grams: pack.grams, meal_date: pack.mealDate, meal: pack.meal, cut: pack.cut })) }
      : {}),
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
      ...(row.pack_no == null
        ? {}
        : { pack: { no: row.pack_no, mealDate: row.pack_meal_date, meal: row.pack_meal, cut: row.pack_cut } }),
      ...(row.refrozen ? { refrozen: true } : {}),
      ...(row.thawed_on ? { thawedOn: row.thawed_on } : {}),
    })),
    error: null,
  }
}

// Envases comprados para esas semanas de compra que aún tienen algo en casa (los vacíos no cuentan).
export async function fetchListPurchases(householdId: string, mondays: string[]): Promise<Result<WeekPurchase[]>> {
  const { data, error } = await supabase
    .from('stock_items')
    .select('id, food_id, list_week, location, created_at, opened_on, thawed_on, pack_no, pack_leftover, stock_movements(kind, delta)')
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
          openedOn: row.opened_on,
          ...(row.thawed_on ? { thawedOn: row.thawed_on } : {}),
          touched: row.opened_on !== null || row.stock_movements.some((movement) => movement.kind !== 'purchase' && movement.kind !== 'move'),
          moved: row.stock_movements.some((movement) => movement.kind === 'move'),
          packed: typeof row.pack_no === 'number',
          leftover: row.pack_leftover === true,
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

// «Dónde guardar» con paquetes: entran los paquetes y sale el envase comprado, todo o nada.
export async function repackPurchase(householdId: string, itemId: string, entry: StockEntry): Promise<Result<null>> {
  const { error } = await supabase.rpc('repack_purchase', { hid: householdId, item: itemId, entry: entryPayload(entry) })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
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

// Mueve el envase (o `grams` de él) y marca o desmarca como recongelado lo que queda en el destino (mejora 88).
export async function moveStockRefrozen(
  householdId: string,
  itemId: string,
  to: StorageLocation,
  refrozen: boolean,
  grams?: number,
): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('move_stock_refrozen', {
    hid: householdId,
    item: itemId,
    to_location: to,
    mark: refrozen,
    ...(grams === undefined ? {} : { quantity: grams }),
  })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data, error: null }
}

// «No está descongelado»: quita la marca de algo que no venía congelado.
export async function clearStockThawed(householdId: string, itemId: string): Promise<Result<null>> {
  const { error } = await supabase.rpc('clear_stock_thawed', { hid: householdId, item: itemId })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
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

// «He usado 100 g» de un envase concreto. Devuelve los gramos que de verdad salieron (como mucho, lo que había en él).
export async function spendStockItem(householdId: string, itemId: string, grams: number): Promise<Result<number>> {
  const { data, error } = await supabase.rpc('use_stock_item', { hid: householdId, item: itemId, grams })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: Number(data), error: null }
}

// «Está cerrado»: deshace un envase marcado como abierto por error.
export async function closeStock(householdId: string, itemId: string): Promise<Result<null>> {
  const { error } = await supabase.rpc('close_stock', { hid: householdId, item: itemId })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}

// Corrige desde cuándo lleva abierto un envase (`openedOn` en ISO).
export async function setStockOpenedOn(householdId: string, itemId: string, openedOn: string): Promise<Result<null>> {
  const { error } = await supabase.rpc('set_stock_opened_on', { hid: householdId, item: itemId, on_date: openedOn })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}

// Cuánto sale de cada envase.
export type StockPart = { itemId: string; quantity: number }

const UNDO_TOO_LATE = 'Ese envase ya ha cambiado: no se puede deshacer.'

// «Tirar» o acabar envases, todo o nada. Devuelve los movimientos creados, que es lo que se puede deshacer.
export async function removeStock(householdId: string, parts: StockPart[], reason: 'discard' | 'consume'): Promise<Result<string[]>> {
  const { data, error } = await supabase.rpc('remove_stock', {
    hid: householdId,
    parts: parts.map(({ itemId, quantity }) => ({ item: itemId, quantity })),
    reason,
  })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data, error: null }
}

export async function undoRemoveStock(householdId: string, movements: string[]): Promise<Result<null>> {
  const { error } = await supabase.rpc('undo_remove_stock', { hid: householdId, movements })
  if (!error) return { data: null, error: null }
  return failure(error.message.includes('stock_changed') ? UNDO_TOO_LATE : catalogErrorMessage(error, SAVE_FAILED))
}

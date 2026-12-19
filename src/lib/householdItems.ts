import { HOUSEHOLD_UNITS } from '@/lib/householdUnits'
import { catalogErrorMessage, SAVE_FAILED } from '@/lib/catalogErrors'
import type { StoreKind } from '@/lib/catalogLabels'
import { setFoodPresence } from '@/lib/foodPresence'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// Apunta un producto de Mercadona en la lista de la casa (papel higiénico, detergente…). Crea el producto de casa si
// no existía y lo deja en «no hay»: eso es lo que lo pone en la lista. Devuelve el id del alimento.
export async function addHouseholdItem(householdId: string, productId: string): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('add_household_item', { hid: householdId, product: productId })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  return { data, error: null }
}

export type NewHouseholdItem = {
  name: string
  // Una de HOUSEHOLD_UNITS (`key`); null = sin unidad elegida.
  unit: string | null
  // «Otra cosa de casa» solo ofrece Mercadona u Otra (nunca frutería ni carnicería).
  store: Extract<StoreKind, 'mercadona' | 'other'>
  // Producto de Mercadona al que se vincula (también en lo que no es comida); sin nombre, toma el suyo.
  productId?: string | null
  // Cantidad a comprar esta vez (2 packs de agua); null = sin cantidad.
  quantity?: number | null
}

const MAX_NAME = 80
const MAX_QUANTITY = 10000

// Un texto libre crea siempre un producto de casa (sin macros, «hay / no hay» en Stock) y lo deja en «no hay», o sea,
// en la lista de la compra. Si ya existe uno con ese nombre (o ese producto de Mercadona), lo reutiliza.
export async function createHouseholdItem(householdId: string, item: NewHouseholdItem): Promise<Result<string>> {
  const name = item.name.trim()
  if (name === '' && !item.productId) return failure('Escribe el nombre del producto.', 'name')
  if (name.length > MAX_NAME) return failure(`El nombre admite hasta ${MAX_NAME} caracteres.`, 'name')
  if (item.unit !== null && !HOUSEHOLD_UNITS.some((unit) => unit.key === item.unit)) {
    return failure('Elige una de las unidades de la lista.', 'unit')
  }
  const quantity = item.quantity ?? null
  if (quantity !== null && !(Number.isFinite(quantity) && quantity > 0 && quantity <= MAX_QUANTITY)) {
    return failure('Pon una cantidad mayor que 0.', 'quantity')
  }
  const { data, error } = await supabase.rpc('create_household_item', {
    hid: householdId,
    item_name: name,
    store: item.store,
    ...(item.unit === null ? {} : { unit: item.unit }),
    ...(item.productId ? { product: item.productId } : {}),
    ...(quantity === null ? {} : { qty: quantity }),
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  return { data, error: null }
}

// Cambia la cantidad a comprar de un producto de casa (null la borra); no toca si «hay» o «no hay».
export async function setHouseholdQuantity(householdId: string, foodId: string, quantity: number | null): Promise<Result<null>> {
  if (quantity !== null && !(Number.isFinite(quantity) && quantity > 0 && quantity <= MAX_QUANTITY)) {
    return failure('Pon una cantidad mayor que 0.', 'quantity')
  }
  const { error } = await supabase.rpc('set_household_quantity', {
    hid: householdId,
    food: foodId,
    ...(quantity === null ? {} : { qty: quantity }),
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  return { data: null, error: null }
}

// «No hay» en Stock: el producto entra en la lista de la compra (un producto de casa está en la lista mientras no «haya»,
// así que no hace falta una fila aparte en `shopping_extras`). Con `quantity` apunta cuánto; sin ella conserva la
// recordada de la última vez.
export async function markHouseholdMissing(householdId: string, foodId: string, quantity?: number | null): Promise<Result<null>> {
  if (quantity !== undefined) {
    const saved = await setHouseholdQuantity(householdId, foodId, quantity)
    if (saved.error) return saved
  }
  return setFoodPresence(householdId, foodId, false)
}

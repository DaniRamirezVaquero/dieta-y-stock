import { fetchFoodPresence, type FoodPresence } from '@/lib/foodPresence'
import { fetchFoods, type Food } from '@/lib/foods'
import { formatWanted, wantedQuantity } from '@/lib/householdUnits'
import { normalizeSearch } from '@/lib/text'
import { dataOf, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { pick } from './shoppingWrite'

// Productos de casa (no comida) por el MCP (issue 475): crear, pedir con cantidad, cambiar la cantidad y borrar. El
// «hay / no hay» va en anadir_stock y quitar_stock.

type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
const fail = (motivo: string): Outcome => ({ hecho: false, motivo })
const done = (detalle: Record<string, unknown>): Outcome => ({ hecho: true, detalle })

export type HouseholdData = { foods: Food[]; presence: Map<string, FoodPresence> }
export type LoadHousehold = (householdId: string) => Promise<HouseholdData>

const load: LoadHousehold = async (householdId) => {
  const [foods, presence] = await Promise.all([fetchFoods(householdId, { withHousehold: true }), fetchFoodPresence(householdId)])
  return { foods: dataOf(foods), presence: dataOf(presence) }
}

const REASONS: Record<string, string> = {
  name_taken: 'Ese nombre ya es de un alimento de la comida: los productos de casa van aparte.',
  product_not_found: 'Ese producto de Mercadona ya no está: búscalo otra vez.',
  invalid_item: 'Ese producto de casa no vale así.',
  not_member: 'La persona del token no es de esta casa.',
}

export type HouseholdInput = {
  accion: 'crear' | 'pedir' | 'cantidad' | 'borrar'
  nombre: string
  unidad?: string
  tienda?: 'mercadona' | 'otra'
  producto_mercadona?: string
  cantidad?: number
}

async function call(args: Record<string, unknown>) {
  const { data, error } = await writeRpc('mcp_household_item', args)
  if (!error) return { error: null, data: data as string }
  console.error('mcp', { tool: 'producto_de_casa', reason: error.message })
  const known = Object.keys(REASONS).find((key) => error.message.includes(key))
  return { error: known ? REASONS[known] : 'No se ha podido guardar.', data: null }
}

const state = (data: HouseholdData, food: Food) => {
  const presence = data.presence.get(food.id)
  const wanted = wantedQuantity(food.householdUnit, presence)
  return {
    hay: presence?.inStock === true,
    en_la_lista: presence?.inStock !== true,
    ...(wanted ? { cantidad_pedida: formatWanted(wanted) } : {}),
  }
}

export async function householdItem(owner: Owner, input: HouseholdInput, loadData: LoadHousehold = load): Promise<Outcome> {
  const data = await loadData(owner.householdId)
  const base = { person: owner.userId, hid: owner.householdId, food: null, item_name: null, unit: null, store: null, product: null, qty: null }
  if (input.accion === 'crear') {
    const same = data.foods.find((food) => normalizeSearch(food.name) === normalizeSearch(input.nombre))
    if (same && !same.household) return fail(REASONS.name_taken)
    const { error } = await call({
      ...base,
      action: 'crear',
      item_name: input.nombre,
      unit: input.unidad ?? null,
      store: input.tienda === 'mercadona' || (!input.tienda && input.producto_mercadona) ? 'mercadona' : 'other',
      product: input.producto_mercadona ?? null,
      qty: input.cantidad || null,
    })
    if (error) return fail(error)
    return done({
      producto: same?.name ?? input.nombre,
      ...(same ? { aviso: 'Ya existía: lo he reutilizado.', antes: state(data, same) } : {}),
      ahora: { en_la_lista: true, ...(input.cantidad ? { cantidad_pedida: input.cantidad } : {}) },
    })
  }
  const found = pick(data.foods.filter((food) => food.household), input.nombre, 'entre los productos de casa')
  if (typeof found === 'string') {
    const isFood = typeof pick(data.foods.filter((food) => !food.household), input.nombre) !== 'string'
    return fail(isFood && input.accion === 'borrar' ? `${found} Para borrar comida está borrar_alimento.` : found)
  }
  if (input.accion === 'cantidad' && input.cantidad === undefined) return fail('Di qué cantidad (0 para no recordar ninguna).')
  const { error } = await call({ ...base, action: input.accion, food: found.id, qty: input.cantidad || null })
  if (error) return fail(error)
  const before = state(data, found)
  if (input.accion === 'borrar') return done({ producto: found.name, borrado: true, antes: before })
  const unit = found.householdUnit
  const remembered = input.accion === 'cantidad' ? input.cantidad : (input.cantidad ?? data.presence.get(found.id)?.wantQty ?? undefined)
  const wanted = wantedQuantity(unit, { wantQty: remembered })
  return done({
    producto: found.name,
    antes: before,
    ahora: {
      hay: input.accion === 'pedir' ? false : before.hay,
      en_la_lista: input.accion === 'pedir' ? true : before.en_la_lista,
      ...(wanted ? { cantidad_pedida: formatWanted(wanted) } : {}),
    },
  })
}

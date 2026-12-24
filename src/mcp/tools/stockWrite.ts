import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import { fetchDishes, type Dish } from '@/lib/dishes'
import { fetchFoods, type Food } from '@/lib/foods'
import { fetchStock, type StockItem } from '@/lib/stock'
import { dataOf, round, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { pick } from './shoppingWrite'

// Stock a mano por el MCP (issue 69): añadir, quitar (gastado o tirado) y mover de sitio. Las RPC `mcp_*` reutilizan las
// de la app, así que el orden en que sale o se mueve cada envase es el de la app.

type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
const fail = (motivo: string): Outcome => ({ hecho: false, motivo })
const done = (detalle: Record<string, unknown>): Outcome => ({ hecho: true, detalle })

export type StockWriteData = { foods: Food[]; dishes: Dish[]; stock: StockItem[] }
export type LoadStock = (householdId: string) => Promise<StockWriteData>

const loadStock: LoadStock = async (householdId) => {
  const [foods, dishes, stock] = await Promise.all([
    fetchFoods(householdId, { withHousehold: true }),
    fetchDishes(householdId),
    fetchStock(householdId),
  ])
  return { foods: dataOf(foods), dishes: dataOf(dishes), stock: dataOf(stock) }
}

const REASONS: Record<string, string> = {
  nothing_in_stock: 'No hay nada de eso en casa (en ese sitio).',
  invalid_food: 'Ese alimento no está en el catálogo de la casa.',
  invalid_stock: 'Esa cantidad o ese sitio no valen.',
  not_member: 'La persona del token no es de esta casa.',
}

async function call(name: 'mcp_add_stock' | 'mcp_remove_stock' | 'mcp_move_stock', args: Record<string, unknown>) {
  const { data, error } = await writeRpc(name, args)
  if (!error) return { error: null, data: data as unknown }
  console.error('mcp', { tool: name, reason: error.message })
  const known = Object.keys(REASONS).find((key) => error.message.includes(key))
  return { error: known ? REASONS[known] : 'No se ha podido guardar.', data: null }
}

export async function addStockByHand(
  owner: Owner,
  input: { alimento: string; gramos?: number; sitio?: StorageLocation },
  load: LoadStock = loadStock,
): Promise<Outcome> {
  const { foods } = await load(owner.householdId)
  const food = pick(foods, input.alimento, 'en el catálogo')
  if (typeof food === 'string') return fail(food)
  const presence = food.stockMode === 'presence'
  if (!presence && input.gramos === undefined) return fail(`¿Cuántos gramos de «${food.name}»?`)
  const sitio = input.sitio ?? food.location
  const { error } = await call('mcp_add_stock', {
    person: owner.userId,
    hid: owner.householdId,
    food: food.id,
    grams: presence ? null : input.gramos,
    loc: sitio,
  })
  if (error) return fail(error)
  return done(presence ? { alimento: food.name, ahora: 'hay' } : { alimento: food.name, gramos: input.gramos, sitio: LOCATION_LABEL[sitio] })
}

export async function removeStockByHand(
  owner: Owner,
  input: { alimento: string; gramos?: number; todo?: boolean; motivo: 'gastado' | 'tirado'; sitio?: StorageLocation },
  load: LoadStock = loadStock,
): Promise<Outcome> {
  const { foods } = await load(owner.householdId)
  const food = pick(foods, input.alimento, 'en el catálogo')
  if (typeof food === 'string') return fail(food)
  const presence = food.stockMode === 'presence'
  // Quitarlo todo se pide expresamente: olvidar los gramos no puede vaciar la despensa.
  if (!presence && (input.gramos === undefined) === !input.todo) {
    return fail(`Di cuántos gramos de «${food.name}», o «todo» si es todo lo que hay.`)
  }
  const { error, data } = await call('mcp_remove_stock', {
    person: owner.userId,
    hid: owner.householdId,
    food: food.id,
    grams: presence || input.todo ? null : input.gramos,
    reason: input.motivo === 'tirado' ? 'discard' : 'consume',
    loc: input.sitio ?? null,
  })
  if (error) return fail(error)
  return done(presence ? { alimento: food.name, ahora: 'no hay' } : { alimento: food.name, gramos_quitados: round(Number(data)), motivo: input.motivo })
}

export async function moveStockByHand(
  owner: Owner,
  input: { nombre: string; a: StorageLocation; de?: StorageLocation; gramos?: number },
  load: LoadStock = loadStock,
): Promise<Outcome> {
  const { foods, dishes, stock } = await load(owner.householdId)
  const inStock = stock.filter((item) => item.quantity > 0)
  const things = [
    ...foods.map((food) => ({ name: food.name, foodId: food.id, dishId: null })),
    ...dishes.map((dish) => ({ name: dish.name, foodId: null, dishId: dish.id })),
  ].filter((thing) => inStock.some((item) => (thing.foodId ? item.foodId === thing.foodId : item.dishId === thing.dishId)))
  const found = pick(things, input.nombre, 'en el stock')
  if (typeof found === 'string') return fail(found)
  const places = [
    ...new Set(
      inStock
        .filter((item) => (found.foodId ? item.foodId === found.foodId : item.dishId === found.dishId))
        .map((item) => item.location)
        .filter((location) => location !== input.a),
    ),
  ]
  if (places.length === 0) return fail(`«${found.name}» ya está todo ahí (${LOCATION_LABEL[input.a]}).`)
  if (!input.de && places.length > 1) {
    return fail(`«${found.name}» está en ${places.map((place) => LOCATION_LABEL[place]).join(' y ')}: ¿de dónde lo muevo?`)
  }
  const from = input.de ?? places[0]
  if (from === input.a) return fail('El origen y el destino son el mismo sitio.')
  if (found.dishId && input.gramos !== undefined) return fail('Un plato preparado se mueve entero, sin gramos.')
  const { error, data } = await call('mcp_move_stock', {
    person: owner.userId,
    hid: owner.householdId,
    food: found.foodId,
    dish: found.dishId,
    from_location: from,
    to_location: input.a,
    grams: input.gramos ?? null,
  })
  if (error) return fail(error)
  return done({
    nombre: found.name,
    de: LOCATION_LABEL[from],
    a: LOCATION_LABEL[input.a],
    ...(found.dishId ? { raciones: round(Number(data), 1) } : { gramos: round(Number(data)) }),
  })
}

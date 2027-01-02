import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import { fetchDishes, type Dish } from '@/lib/dishes'
import { fetchFoods, type Food } from '@/lib/foods'
import { isLooseFood } from '@/lib/foodPack'
import { addDays } from '@/lib/dates'
import { DEFAULT_DISH_LOCATION, fetchStock, type StockItem } from '@/lib/stock'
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
  invalid_dish: 'Ese plato no está en la casa.',
  loose_food: 'Eso no es un envase que se abra.',
  not_open: 'Los días solo se ponen en un envase abierto.',
  not_found: 'Ese envase ya no está en el stock.',
}

type StockRpc = 'mcp_add_stock' | 'mcp_remove_stock' | 'mcp_move_stock' | 'mcp_add_prepared' | 'mcp_remove_dish_stock' | 'mcp_fix_stock'

async function call(name: StockRpc, args: Record<string, unknown>) {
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

type Reason = 'gastado' | 'tirado'
type Removal = { alimento: string; gramos?: number; raciones?: number; todo?: boolean; motivo: Reason; sitio?: StorageLocation }

const total = (items: StockItem[]) => round(items.reduce((sum, item) => sum + item.quantity, 0), 2)
const KIND = { gastado: 'consume', tirado: 'discard' } as const

export async function removeStockByHand(owner: Owner, input: Removal, load: LoadStock = loadStock): Promise<Outcome> {
  const { foods, dishes, stock } = await load(owner.householdId)
  const here = stock.filter((item) => item.quantity > 0 && (!input.sitio || item.location === input.sitio))
  if (input.gramos !== undefined && input.raciones !== undefined) return fail('Di gramos (un alimento) o raciones (un plato), no las dos.')
  // Con gramos es un alimento; con raciones, un plato preparado; con «todo», cualquiera de los dos.
  const dishThings = dishes
    .filter((dish) => here.some((item) => item.dishId === dish.id))
    .map((dish) => ({ name: dish.name, dish }))
  const candidates: Array<{ name: string; food?: Food; dish?: Dish }> = [
    ...(input.raciones === undefined
      ? foods
          // Con «todo» a secas solo cuenta lo que hay: un alimento sin stock no tapa el plato que se llama parecido.
          .filter((food) => input.gramos !== undefined || !input.todo || food.stockMode === 'presence' || here.some((item) => item.foodId === food.id))
          .map((food) => ({ name: food.name, food }))
      : []),
    ...(input.gramos === undefined ? dishThings : []),
  ]
  const found = pick(candidates, input.alimento, input.raciones === undefined ? 'en el catálogo' : 'entre los platos preparados')
  if (typeof found === 'string') {
    const prepared = input.gramos !== undefined && typeof pick(dishThings, input.alimento, '') !== 'string'
    return fail(prepared ? `«${input.alimento}» es un plato preparado: di raciones o «todo».` : found)
  }
  if (found.dish) return removeDish(owner, found.dish, here, input)
  return removeFood(owner, found.food as Food, here, input)
}

async function removeFood(owner: Owner, food: Food, here: StockItem[], input: Removal): Promise<Outcome> {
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
    reason: KIND[input.motivo],
    loc: input.sitio ?? null,
  })
  if (error) return fail(error)
  if (presence) return done({ alimento: food.name, ahora: 'no hay' })
  const before = total(here.filter((item) => item.foodId === food.id))
  const removed = round(Number(data))
  return done({
    alimento: food.name,
    gramos_quitados: removed,
    gramos_antes: round(before),
    gramos_ahora: round(Math.max(0, before - Number(data))),
    motivo: input.motivo,
  })
}

async function removeDish(owner: Owner, dish: Dish, here: StockItem[], input: Removal): Promise<Outcome> {
  if ((input.raciones === undefined) === !input.todo) {
    return fail(`Di cuántas raciones de «${dish.name}», o «todo» si es todo lo que hay.`)
  }
  const { error, data } = await call('mcp_remove_dish_stock', {
    person: owner.userId,
    hid: owner.householdId,
    dish: dish.id,
    servings: input.todo ? null : input.raciones,
    reason: KIND[input.motivo],
    loc: input.sitio ?? null,
  })
  if (error) return fail(error)
  const before = total(here.filter((item) => item.dishId === dish.id))
  return done({
    plato: dish.name,
    raciones_quitadas: Number(data),
    raciones_antes: before,
    raciones_ahora: Math.max(0, round(before - Number(data), 2)),
    motivo: input.motivo,
  })
}

export async function addPreparedDish(
  owner: Owner,
  input: { plato: string; raciones: number; sitio?: StorageLocation },
  load: LoadStock = loadStock,
): Promise<Outcome> {
  const { dishes, stock } = await load(owner.householdId)
  const dish = pick(dishes, input.plato, 'en los platos de la casa')
  if (typeof dish === 'string') return fail(`${dish} Si el plato no existe, créalo antes con crear_plato.`)
  const location = input.sitio ?? DEFAULT_DISH_LOCATION
  const { error } = await call('mcp_add_prepared', {
    person: owner.userId,
    hid: owner.householdId,
    dish: dish.id,
    servings: input.raciones,
    loc: location,
  })
  if (error) return fail(error)
  const before = total(stock.filter((item) => item.dishId === dish.id))
  return done({
    plato: dish.name,
    raciones: input.raciones,
    sitio: LOCATION_LABEL[location],
    raciones_en_casa_antes: before,
    raciones_en_casa_ahora: round(before + input.raciones, 2),
  })
}

type Fix = { alimento: string; envase?: string; cantidad?: number; abierto?: boolean; dias_abierto?: number }

// «Corregir» de la ficha del envase (`FixPanel`): las mismas reglas, en una sola RPC.
export async function fixStock(owner: Owner, input: Fix, today: string, load: LoadStock = loadStock): Promise<Outcome> {
  if (input.cantidad === undefined && input.abierto === undefined && input.dias_abierto === undefined) {
    return fail('Di qué corrijo: la cantidad, si está abierto o los días que lleva.')
  }
  const { foods, dishes, stock } = await load(owner.householdId)
  const inStock = stock.filter((item) => item.quantity > 0)
  const things: Array<{ name: string; food?: Food; dish?: Dish }> = [
    ...foods.map((food) => ({ name: food.name, food })),
    ...dishes.map((dish) => ({ name: dish.name, dish })),
  ].filter((thing) => inStock.some((item) => ('food' in thing ? item.foodId === thing.food.id : item.dishId === thing.dish.id)))
  const found = pick(things, input.alimento, 'en el stock')
  if (typeof found === 'string') return fail(found)
  const { food, dish } = found
  const mine = inStock.filter((item) => (food ? item.foodId === food.id : item.dishId === dish?.id))
  const out = (item: StockItem) => ({
    ...(input.envase === undefined ? { envase: item.id } : {}),
    sitio: LOCATION_LABEL[item.location],
    ...(dish ? { raciones: item.quantity } : { gramos: item.quantity }),
    ...(item.openedOn ? { abierto_desde: item.openedOn } : {}),
  })
  const target = input.envase === undefined ? (mine.length === 1 ? mine[0] : undefined) : mine.find((item) => item.id === input.envase)
  if (!target) {
    const why = input.envase === undefined ? `Hay varios envases de «${found.name}»: di cuál con «envase».` : `Ese envase no es de «${found.name}» o ya no está.`
    return { hecho: false, motivo: why, detalle: { envases: mine.map((item) => ({ envase: item.id, ...out(item) })) } }
  }
  if (input.cantidad !== undefined) {
    if (dish && (!Number.isInteger(input.cantidad) || input.cantidad > 100)) return fail('Las raciones van de 1 a 100, enteras.')
    if (input.cantidad <= 0) return fail('Para dejarlo a 0 usa quitar_stock.')
  }
  const touchesOpening = input.abierto !== undefined || input.dias_abierto !== undefined
  if (touchesOpening && (dish || isLooseFood(food))) return fail(`«${found.name}» no es un envase que se abra.`)
  const isOpen = input.abierto ?? target.openedOn !== null
  if (input.dias_abierto !== undefined && !isOpen) return fail('Los días solo se ponen en un envase abierto (abierto: true).')

  const { error, data } = await call('mcp_fix_stock', {
    person: owner.userId,
    hid: owner.householdId,
    item: target.id,
    quantity: input.cantidad ?? null,
    opened: input.abierto ?? null,
    days: input.dias_abierto ?? null,
  })
  if (error) return fail(error)
  // Al abrir una unidad de un lote queda abierta otra fila.
  const opened = typeof data === 'string' ? data : target.id
  const openedOn =
    input.dias_abierto !== undefined
      ? addDays(today, -input.dias_abierto)
      : input.abierto === false
        ? null
        : (target.openedOn ?? (input.abierto ? today : null))
  return done({
    alimento: found.name,
    envase: opened,
    antes: out(target),
    ahora: {
      sitio: LOCATION_LABEL[target.location],
      ...(opened !== target.id
        ? { separado_de: target.id }
        : dish
          ? { raciones: input.cantidad ?? target.quantity }
          : { gramos: input.cantidad ?? target.quantity }),
      ...(openedOn ? { abierto_desde: openedOn } : { abierto: false }),
    },
  })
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

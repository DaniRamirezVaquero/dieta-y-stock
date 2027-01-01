import type { StorageLocation } from '@/lib/catalogLabels'
import { todayISO } from '@/lib/dates'
import { foodOpenGrams, isLooseFood } from '@/lib/foodPack'
import type { Food } from '@/lib/foods'
import type { ProposalLine } from '@/lib/mealConsumption'
import type { StockItem } from '@/lib/stock'
import { isScrap } from '@/lib/isScrap'
import { LOCATION_FROM } from '@/lib/stockView'

// De qué envases saldría cada línea de la confirmación, repitiendo el orden del servidor.

const DECIMALS_FACTOR = 10
const NOTHING_AT_HOME = 'No hay en casa'
const round1 = (value: number) => Math.round(value * DECIMALS_FACTOR) / DECIMALS_FACTOR

// Orden en el que el servidor saca del stock (private.consume_food): primero lo de fuera
// del congelador —los abiertos por fecha de apertura y luego los cerrados de nevera → despensa— y el congelador solo
// para lo que falte, también antes lo abierto. A igualdad, por fecha de entrada. Si cambias uno, cambia el otro.
const FOOD_LOCATION_RANK: Record<StorageLocation, number> = { fridge: 0, pantry: 1, freezer: 2 }
// Platos preparados (private.consume_dish): nevera → congelador → despensa.
const DISH_LOCATION_RANK: Record<StorageLocation, number> = { fridge: 0, freezer: 1, pantry: 2 }

function consumptionOrder(items: StockItem[], isDish: boolean): StockItem[] {
  const rank = isDish ? DISH_LOCATION_RANK : FOOD_LOCATION_RANK
  const freezerLast = (item: StockItem) => (!isDish && item.location === 'freezer' ? 1 : 0)
  const openedFirst = (item: StockItem) => (!isDish && item.openedOn !== null ? 0 : 1)
  return [...items].sort(
    (a, b) =>
      freezerLast(a) - freezerLast(b) ||
      openedFirst(a) - openedFirst(b) ||
      (a.openedOn ?? '').localeCompare(b.openedOn ?? '') ||
      rank[a.location] - rank[b.location] ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  )
}

// Los envases de los que saldría una línea, en el orden del servidor, y lo que quedaría sin cubrir.
function takenFrom(line: ProposalLine, stock: StockItem[]): { used: StockItem[]; remaining: number } {
  const isDish = 'dishId' in line.target
  const targetId = 'dishId' in line.target ? line.target.dishId : line.target.foodId
  const mine = stock.filter((item) => (isDish ? item.dishId === targetId : item.foodId === targetId) && item.quantity > 0)
  let remaining = line.quantity
  const used: StockItem[] = []
  for (const item of consumptionOrder(mine, isDish)) {
    if (remaining <= 0.005) break
    used.push(item)
    remaining -= item.quantity
  }
  return { used, remaining }
}

// Cuánto saldría de cada envase de un alimento al gastar `grams`, en el orden del servidor.
export function takenByItem(foodId: string, grams: number, stock: StockItem[]): Map<string, number> {
  const taken = new Map<string, number>()
  let remaining = grams
  for (const item of consumptionOrder(stock.filter((candidate) => candidate.foodId === foodId && candidate.quantity > 0), false)) {
    if (remaining <= 0.005) break
    taken.set(item.id, Math.min(item.quantity, remaining))
    remaining -= item.quantity
  }
  return taken
}

export type Allocation = { text: string; short: number }

const PLACE_NAME: Record<StorageLocation, string> = { pantry: 'la despensa', fridge: 'la nevera', freezer: 'el congelador' }

// De dónde saldría una línea con el orden del servidor, y lo que faltaría.
export function allocationText(line: ProposalLine, stock: StockItem[]): Allocation {
  const isDish = 'dishId' in line.target
  const { used, remaining } = takenFrom(line, stock)
  const short = Math.max(0, round1(remaining))
  if (used.length === 0) return { text: NOTHING_AT_HOME, short: line.quantity }

  // Un sitio una sola vez, con «del abierto» si lo primero que se usa allí es un envase abierto.
  const places = new Map<StorageLocation, boolean>()
  for (const item of used) if (!places.has(item.location)) places.set(item.location, !isDish && item.openedOn !== null)
  const anyOpened = [...places.values()].some(Boolean)
  const text = anyOpened
    ? [...places].map(([place, opened]) => (opened ? `del abierto ${LOCATION_FROM[place]}` : LOCATION_FROM[place])).join(' y ')
    : [...places.keys()].map((place, index) => (index === 0 ? LOCATION_FROM[place] : PLACE_NAME[place])).join(' y ')
  return { text, short }
}

export type Leftover = { itemId: string; grams: number }

// Holgura con la que el servidor se lleva entero un envase cerrado (private.consume_food). Si cambias una, la otra.
const SERVER_TOLERANCE_G = 0.5
// Las cantidades del libro de movimientos tienen dos decimales.
const round2 = (value: number) => Math.round(value * 100) / 100

// Lo que quedaría en el último envase de la fila `item` tras sacar `taken` gramos. De un lote cerrado el servidor
// abre un solo envase (foodOpenGrams): el resto del lote sigue cerrado y no es culillo.
function restOfPack(item: StockItem, taken: number, pack: number | undefined): number {
  const rest = round2(item.quantity - taken)
  if (item.openedOn !== null) return rest
  if (rest <= SERVER_TOLERANCE_G) return 0
  if (pack === undefined || item.quantity <= pack + SERVER_TOLERANCE_G) return rest
  const whole = Math.floor((taken + SERVER_TOLERANCE_G) / pack) * pack
  const partial = round2(taken - whole)
  if (partial <= SERVER_TOLERANCE_G) return 0
  return round2(Math.min(pack, item.quantity - whole) - partial)
}

// El resto que dejaría una línea de un alimento: lo que quedaría en el último envase que usa, si es un resto
// (`isScrap`, issue 420). null si no lo es, si falta stock o si es un plato.
export function leftoverAfter(line: ProposalLine, stock: StockItem[], food?: Food): Leftover | null {
  if (!('foodId' in line.target)) return null
  const { used, remaining } = takenFrom(line, stock)
  const last = used.at(-1)
  if (!last || remaining > 0.005) return null
  // `remaining` es negativo o cero: lo que sobra de la última fila.
  const grams = restOfPack(last, round2(last.quantity + remaining), foodOpenGrams(food))
  return isScrap(grams, line.quantity, food) ? { itemId: last.id, grams } : null
}

// El stock tras sacar una línea. De la última fila que usa queda un envase abierto con su resto y, si era un lote
// cerrado, lo que sigue sin abrir.
function without(stock: StockItem[], line: ProposalLine, food: Food | undefined): StockItem[] {
  const { used, remaining } = takenFrom(line, stock)
  const last = used.at(-1)
  if (!last) return stock
  const spent = new Set(used.map((item) => item.id))
  const kept = stock.filter((item) => !spent.has(item.id))
  const rest = round2(Math.max(0, -remaining))
  if (rest <= 0) return kept
  if (last.dishId !== null) return [...kept, { ...last, quantity: rest }]
  const open = restOfPack(last, round2(last.quantity - rest), foodOpenGrams(food))
  // Lo suelto no se abre: queda como estaba, con menos.
  if (isLooseFood(food)) return [...kept, { ...last, quantity: rest }]
  const openedOn = last.openedOn ?? todayISO()
  // Con un número justo de envases no se abre ninguno: el resto sigue como estaba.
  if (open <= 0) return [...kept, { ...last, quantity: rest }]
  const closed = last.openedOn === null ? round2(rest - open) : 0
  // Un cerrado que se abre pasa a su sitio de abierto (private.open_stock_item), que puede ser el congelador.
  const location = last.openedOn === null ? (food?.openedLocation ?? last.location) : last.location
  return [
    ...kept,
    { ...last, quantity: open, openedOn, location },
    ...(closed > 0 ? [{ ...last, id: `${last.id}:rest`, quantity: closed }] : []),
  ]
}

// El stock que encontrará cada línea, sacándolas en orden: varias pueden gastar del mismo envase.
export function stockPerLine(lines: ProposalLine[], stock: StockItem[], foods: Map<string, Food>): StockItem[][] {
  let left = stock
  return lines.map((line) => {
    const found = left
    left = without(left, line, 'foodId' in line.target ? foods.get(line.target.foodId) : undefined)
    return found
  })
}

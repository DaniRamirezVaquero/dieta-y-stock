import type { StorageLocation } from '@/lib/catalogLabels'
import type { Food } from '@/lib/foods'
import type { ShoppingList, ShoppingRow } from '@/lib/shoppingList'
import { normalizeSearch } from '@/lib/text'
import type { Owner } from '../shared'
import { loadCurrentShopping } from './shopping'
import { writeClient } from '../writeClient'

type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }

const DONE = (detalle: Record<string, unknown>): Outcome => ({ hecho: true, detalle })
const NOT_DONE = (motivo: string): Outcome => ({ hecho: false, motivo })

// Una sola coincidencia: el nombre exacto gana; si hay varias parecidas, no se adivina.
function pick<T extends { name: string }>(items: T[], wanted: string): T | string {
  const target = normalizeSearch(wanted)
  const exact = items.filter((item) => normalizeSearch(item.name) === target)
  const found = exact.length > 0 ? exact : items.filter((item) => normalizeSearch(item.name).includes(target))
  if (found.length === 1) return found[0]
  if (found.length === 0) return `No hay nada llamado «${wanted}» en la lista.`
  return `«${wanted}» es ambiguo, dime cuál: ${found.map((item) => item.name).join(', ')}.`
}

const allRows = (list: ShoppingList): ShoppingRow[] => [...list.stores.flatMap((store) => store.rows), ...list.freshWeeks.flatMap((week) => week.rows)]

const REASONS: Record<string, string> = {
  stock_changed: 'La compra ya se abrió o se gastó: no he tocado nada. Se corrige desde la app.',
  nothing_to_undo: 'No hay ninguna compra que deshacer.',
  not_member: 'La persona del token no es de esta casa.',
  invalid_food: 'Ese alimento no se puede añadir así.',
}

async function call(name: 'mcp_buy' | 'mcp_unbuy' | 'mcp_add_shopping_extra', args: Record<string, unknown>) {
  // Las tres RPC existen en la base (migración mcp_write); los tipos generados se regeneran con `npm run db:types`.
  const { data, error } = await writeClient().rpc(name as never, args as never)
  if (error) {
    console.error('mcp', { tool: name, reason: error.message })
    const known = Object.keys(REASONS).find((key) => error.message.includes(key))
    return { error: known ? REASONS[known] : 'No se ha podido guardar.', data: null }
  }
  return { error: null, data }
}

// Marcar comprado: lo mismo que marcar la fila en «Compra», con la cantidad redondeada y el sitio habitual.
export async function buyRow(owner: Owner, name: string, today: string): Promise<Outcome> {
  const { list, foods } = await loadCurrentShopping(owner, today)
  const found = pick(allRows(list).filter((row) => !row.checked), name)
  if (typeof found === 'string') return NOT_DONE(found)
  const grams = found.toBuy?.grams ?? 0
  if (!found.presence && grams <= 0) return NOT_DONE(`«${found.name}» es «a gusto», sin cantidad: márcalo en la app.`)
  const location: StorageLocation = (foods.get(found.foodId) as Food).location
  const { error } = await call('mcp_buy', {
    person: owner.userId,
    hid: owner.householdId,
    food: found.foodId,
    grams,
    loc: location,
    week: found.listWeek,
  })
  return error ? NOT_DONE(error) : DONE({ alimento: found.name, gramos: grams, semana_de_compra: found.listWeek })
}

// Desmarcar: deshace la compra intacta; si se abrió o se gastó, no toca nada.
export async function unbuyRow(owner: Owner, name: string, today: string): Promise<Outcome> {
  const { list } = await loadCurrentShopping(owner, today)
  const found = pick(allRows(list).filter((row) => row.checked), name)
  if (typeof found === 'string') return NOT_DONE(found)
  const { error } = await call('mcp_unbuy', {
    person: owner.userId,
    hid: owner.householdId,
    food: found.foodId,
    weeks: found.purchaseWeeks,
  })
  return error ? NOT_DONE(error) : DONE({ alimento: found.name })
}

// Extra: un alimento del catálogo (no de la casa) a la lista de esta semana; sin gramos = a ojo.
export async function addExtra(owner: Owner, name: string, grams: number | null, today: string): Promise<Outcome> {
  const { foods, monday } = await loadCurrentShopping(owner, today)
  const found = pick([...foods.values()].filter((food) => !food.household), name)
  if (typeof found === 'string') return NOT_DONE(found.replace('en la lista', 'en el catálogo'))
  const { error } = await call('mcp_add_shopping_extra', {
    person: owner.userId,
    hid: owner.householdId,
    food: found.id,
    week: monday,
    grams,
  })
  return error ? NOT_DONE(error) : DONE({ alimento: found.name, gramos: grams ?? 'a ojo', semana_de_compra: monday })
}

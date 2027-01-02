import type { ShoppingList, ShoppingRow } from '@/lib/shoppingList'
import { round, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { resyncPlan, RESYNC_NOTE, type Resync } from './planResync'
import { loadCurrentShopping } from './shopping'
import { pick } from './shoppingWrite'

// «Quitar lo añadido», «Esta vez no» y volver a pedir, y el equivalente de casa, como en la pantalla «Compra» (475).

type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
const fail = (motivo: string): Outcome => ({ hecho: false, motivo })
const done = (detalle: Record<string, unknown>): Outcome => ({ hecho: true, detalle })

export type ShoppingAction = 'quitar_extra' | 'esta_vez_no' | 'volver_a_pedir' | 'usar_equivalente' | 'no_usar_equivalente'

export type Current = Pick<Awaited<ReturnType<typeof loadCurrentShopping>>, 'list' | 'lastMonday'>
type Deps = { load?: (owner: Owner, today: string) => Promise<Current>; resync?: Resync; now?: Date }

const REASONS: Record<string, string> = {
  invalid_food: 'Ese alimento no está en el catálogo de la casa.',
  invalid_item: 'Eso ya no vale: vuelve a mirar la lista.',
  not_member: 'La persona del token no es de esta casa.',
}

async function call(name: 'mcp_adjust_shopping' | 'mcp_set_margin', args: Record<string, unknown>) {
  const { data, error } = await writeRpc(name, args)
  if (!error) return { error: null, data: data as number }
  console.error('mcp', { tool: name, reason: error.message })
  const known = Object.keys(REASONS).find((key) => error.message.includes(key))
  return { error: known ? REASONS[known] : 'No se ha podido guardar.', data: null }
}

const visibleRows = (list: ShoppingList): ShoppingRow[] => [
  ...list.stores.flatMap((store) => store.rows),
  ...list.freshWeeks.flatMap((week) => week.rows),
]

// El nombre elige el alimento; si está en varias semanas, hace falta la semana.
function pickRow(rows: ShoppingRow[], name: string, week: string | undefined, where: string): ShoppingRow | string {
  const byFood = new Map(rows.map((row) => [row.foodId, { name: row.name, foodId: row.foodId }]))
  const food = pick([...byFood.values()], name, where)
  if (typeof food === 'string') return food
  const mine = rows.filter((row) => row.foodId === food.foodId && (!week || row.listWeek === week))
  if (mine.length === 1) return mine[0]
  if (mine.length === 0) return `«${food.name}» no está en la semana del ${week}.`
  return `«${food.name}» está en varias semanas: di cuál (semana: ${mine.map((row) => row.listWeek).join(' o ')}).`
}

export async function adjustShopping(
  owner: Owner,
  input: { accion: ShoppingAction; alimento: string; semana?: string },
  today: string,
  deps: Deps = {},
): Promise<Outcome> {
  const { list, lastMonday } = await (deps.load ?? loadCurrentShopping)(owner, today)
  const base = { person: owner.userId, hid: owner.householdId, action: input.accion, use_food: null, grams: null, week: null as string | null }

  if (input.accion === 'quitar_extra') {
    // Como en la app, solo lo que lleva algo añadido a mano; lo que pide el plan se queda.
    const rows = [...visibleRows(list), ...list.skipped].filter((row) => !row.household && row.notes.includes('extra'))
    const row = pickRow(rows, input.alimento, undefined, 'con algo añadido a mano')
    const found = typeof row === 'string' ? pick(rows, input.alimento, 'con algo añadido a mano') : row
    if (typeof found === 'string') return fail(found)
    const { error, data } = await call('mcp_adjust_shopping', { ...base, food: found.foodId, week: lastMonday })
    if (error) return fail(error)
    if (data === 0) return fail(`«${found.name}» ya no tenía nada añadido a mano.`)
    return done({ alimento: found.name, quitado: 'lo añadido a mano', lo_del_plan: 'se queda' })
  }

  if (input.accion === 'volver_a_pedir') {
    const found = pickRow(list.skipped, input.alimento, input.semana, 'entre lo que esta vez no se compra')
    if (typeof found === 'string') return fail(found)
    const { error } = await call('mcp_adjust_shopping', { ...base, food: found.foodId, week: found.listWeek })
    return error ? fail(error) : done({ alimento: found.name, semana_de_compra: found.listWeek, antes: 'no se compraba', ahora: 'en la lista' })
  }

  if (input.accion === 'esta_vez_no') {
    const rows = visibleRows(list).filter((row) => !row.household && !row.checked)
    const found = pickRow(rows, input.alimento, input.semana, 'pendiente en la lista')
    if (typeof found === 'string') return fail(found)
    const { error } = await call('mcp_adjust_shopping', { ...base, food: found.foodId, week: found.listWeek })
    return error ? fail(error) : done({ alimento: found.name, semana_de_compra: found.listWeek, antes: 'en la lista', ahora: 'esta vez no' })
  }

  const use = input.accion === 'usar_equivalente'
  const rows = visibleRows(list).filter((row) => row.swap && row.swap.accepted !== use)
  const found = pickRow(rows, input.alimento, input.semana, use ? 'con un equivalente por aceptar' : 'con un equivalente aceptado o propuesto')
  if (typeof found === 'string') return fail(found)
  const swap = found.swap as NonNullable<ShoppingRow['swap']>
  const { error } = await call('mcp_adjust_shopping', { ...base, food: found.foodId, use_food: swap.foodId, grams: swap.available })
  if (error) return fail(error)
  const synced = await (deps.resync ?? resyncPlan)(owner, deps.now ?? new Date())
  return done({
    alimento: found.name,
    equivalente: swap.name,
    antes: swap.accepted ? 'se usaba' : 'propuesto',
    ahora: use ? 'se usa lo de casa' : 'no se usa',
    en_casa_g: round(swap.available),
    ...(synced ? {} : { aviso: RESYNC_NOTE }),
  })
}

export async function setMargin(owner: Owner, pct: number): Promise<Outcome> {
  const { error, data } = await call('mcp_set_margin', { person: owner.userId, hid: owner.householdId, pct })
  return error ? fail(error) : done({ margen_antes_pct: data, margen_ahora_pct: pct })
}


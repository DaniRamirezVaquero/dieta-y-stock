import { LOAD_FAILED } from '@/lib/catalogErrors'
import { fetchFoods, type Food } from '@/lib/foods'
import { suggestMercadonaProducts } from '@/lib/mercadona'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { supabase } from '@/lib/supabase'
import { fetchMarkedPurchases, markedByLine, type MarkedPurchase } from '@/lib/receipt/markedPurchases'
import type { ReceiptLine } from '@/lib/receipt/parseReceipt'
import {
  defaultListWeek,
  importPayload,
  lineGrams,
  matchReceipt,
  otherListWeek,
  receiptAlias,
  type LineDecision,
  type MatchedLine,
  type ReceiptAlias,
} from '@/lib/receipt/receiptMatch'
import { decisionOf, lineProblem, initialDraft } from '@/lib/receipt/reviewDraft'
import { fetchReceiptAliases } from '@/lib/receipt/receipts'
import { dataOf, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { pick } from './shoppingWrite'

// Ticket de Mercadona ya leído por el agente (issue 475). Solo código de factura, fecha y líneas: nunca importes,
// tienda, teléfono ni pago.

type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
const fail = (motivo: string, detalle?: unknown): Outcome => ({ hecho: false, motivo, ...(detalle ? { detalle } : {}) })

export type TicketLine = {
  descripcion: string
  unidades?: number
  peso_kg?: number
  alimento?: string
  gramos_por_unidad?: number
  ignorar?: boolean
  saltar?: boolean
  dos_compras?: boolean
}
export type Ticket = { codigo: string; fecha: string; semana?: string; lineas: TicketLine[] }

export type TicketData = {
  foods: Food[]
  aliases: ReceiptAlias[]
  suggestions: ReadonlyMap<string, MercadonaProduct[]>
  marked: MarkedPurchase[]
  imported: boolean
}
export type LoadTicket = (householdId: string, ticket: Ticket) => Promise<TicketData>

const load: LoadTicket = async (householdId, ticket) => {
  const [foods, aliases, marked, imported] = await Promise.all([
    fetchFoods(householdId, { withHousehold: true }),
    fetchReceiptAliases(householdId),
    fetchMarkedPurchases(householdId, ticket.fecha),
    supabase.from('receipts').select('code').eq('household_id', householdId).eq('code', ticket.codigo),
  ])
  if (imported.error) throw new Error(LOAD_FAILED)
  const known = new Set(dataOf(aliases).map((alias) => alias.alias))
  const fresh = ticket.lineas.map((line) => line.descripcion).filter((text) => !known.has(receiptAlias(text)))
  // Sin propuestas de Mercadona la revisión sigue, como en la app.
  const proposals = await suggestMercadonaProducts(fresh, 'all', { get: true })
  return {
    foods: dataOf(foods),
    aliases: dataOf(aliases),
    suggestions: proposals.data ?? new Map(),
    marked: dataOf(marked),
    imported: imported.data.length > 0,
  }
}

// Como el lector del PDF: las líneas repetidas se suman.
function grouped(lines: TicketLine[]): Array<TicketLine & { line: ReceiptLine }> {
  const result = new Map<string, TicketLine & { line: ReceiptLine }>()
  for (const entry of lines) {
    const key = receiptAlias(entry.descripcion)
    const count = entry.unidades ?? 1
    const before = result.get(key)
    if (before) {
      before.line.count += count
      if (entry.peso_kg !== undefined) before.line.weightKg = (before.line.weightKg ?? 0) + entry.peso_kg
      continue
    }
    result.set(key, {
      ...entry,
      line: { description: entry.descripcion, count, weightKg: entry.peso_kg ?? null, amountCents: 0 },
    })
  }
  return [...result.values()]
}

const STATUS = { known: 'conocida', ignored: 'ignorada' } as const

function lineOut(entry: MatchedLine, data: TicketData) {
  const decision = entry.decision
  const food = decision.action === 'stock' ? data.foods.find((candidate) => candidate.id === decision.foodId) : undefined
  const product = data.suggestions.get(entry.key)?.[0]
  return {
    descripcion: entry.line.description,
    ...(entry.line.weightKg !== null ? { peso_kg: entry.line.weightKg } : { unidades: entry.line.count }),
    estado: entry.status === 'new' ? (food ? 'propuesta' : 'sin_emparejar') : STATUS[entry.status],
    ...(food ? { alimento: food.name, ...(food.household ? { producto_de_casa: true } : {}) } : {}),
    ...(decision.action === 'stock' && decision.unitGrams !== null ? { gramos_por_unidad: decision.unitGrams } : {}),
    ...(!food && product ? { producto_de_mercadona: { id: product.id, nombre: product.name } } : {}),
  }
}

export async function reviewTicket(owner: Owner, ticket: Ticket, loadData: LoadTicket = load): Promise<Outcome> {
  const data = await loadData(owner.householdId, ticket)
  const rows = grouped(ticket.lineas)
  const matched = matchReceipt(rows.map((row) => row.line), data.aliases, data.foods, data.suggestions)
  const replaced = markedByLine(
    data.marked,
    matched.flatMap((entry) => (entry.decision.action === 'stock' ? [{ key: entry.key, foodId: entry.decision.foodId }] : [])),
  )
  const week = defaultListWeek(ticket.fecha)
  return {
    hecho: true,
    detalle: {
      ya_importado: data.imported,
      semana_de_compra: week,
      otra_semana_posible: otherListWeek(ticket.fecha, week),
      lineas: matched.map((entry) => {
        const marked = replaced.get(entry.key)
        return { ...lineOut(entry, data), ...(marked ? { sustituye_lo_marcado_a_mano_g: marked.grams } : {}) }
      }),
    },
  }
}

const MESSAGES: Record<string, string> = {
  receipt_already_imported: 'Ese ticket ya estaba importado: no cambia nada.',
  invalid_receipt: 'El ticket no vale así.',
  not_found: 'Algún alimento ya no está en el catálogo.',
  not_member: 'La persona del token no es de esta casa.',
}

export async function importTicket(owner: Owner, ticket: Ticket, loadData: LoadTicket = load): Promise<Outcome> {
  const data = await loadData(owner.householdId, ticket)
  if (data.imported) return fail(MESSAGES.receipt_already_imported)
  const rows = grouped(ticket.lineas)
  const matched = matchReceipt(rows.map((row) => row.line), data.aliases, data.foods, data.suggestions)
  const decisions = new Map<string, LineDecision>()
  const separate = new Set<string>()
  const problems: Array<{ descripcion: string; problema: string }> = []
  for (const [index, entry] of matched.entries()) {
    const row = rows[index]
    const problem = (text: string) => problems.push({ descripcion: row.descripcion, problema: text })
    if ([row.alimento, row.ignorar, row.saltar].filter(Boolean).length !== 1) {
      problem('Di una sola cosa: «alimento», «ignorar» o «saltar».')
      continue
    }
    if (row.ignorar || row.saltar) {
      decisions.set(entry.key, { action: row.ignorar ? 'ignore' : 'skip' })
      continue
    }
    const food = pick(data.foods, row.alimento as string, 'en el catálogo')
    if (typeof food === 'string') {
      problem(food)
      continue
    }
    const same = entry.decision.action === 'stock' && entry.decision.foodId === food.id ? entry.decision : null
    const byWeight = entry.line.weightKg !== null
    const grams = food.household || byWeight ? null : (row.gramos_por_unidad ?? same?.unitGrams ?? null)
    const draft = {
      ...initialDraft(entry),
      action: 'stock' as const,
      foodId: food.id,
      gramsText: grams === null ? '' : String(grams),
      productId: same ? same.productId : (food.mercadonaProduct?.id ?? null),
      household: food.household,
    }
    const invalid = lineProblem(entry, draft)
    const decision = decisionOf(entry, draft)
    if (invalid || !decision || (lineGrams(entry.line, decision) ?? 0) <= 0) {
      problem(invalid?.message ?? 'Faltan los gramos por unidad.')
      continue
    }
    if (row.dos_compras) separate.add(entry.key)
    decisions.set(entry.key, decision)
  }
  if (problems.length > 0) return fail('No he escrito nada: hay líneas sin resolver.', { lineas: problems })

  const week = ticket.semana ?? defaultListWeek(ticket.fecha)
  if (![defaultListWeek(ticket.fecha), otherListWeek(ticket.fecha, defaultListWeek(ticket.fecha))].includes(week)) {
    return fail(`La semana tiene que ser ${defaultListWeek(ticket.fecha)} u ${otherListWeek(ticket.fecha, defaultListWeek(ticket.fecha))}.`)
  }
  const payload = importPayload({ code: ticket.codigo, purchasedOn: ticket.fecha }, matched, decisions, week)
  const replaced = markedByLine(
    data.marked,
    payload.lines.flatMap((line) => (line.action === 'stock' ? [{ key: line.alias, foodId: line.food_id as string }] : [])),
  )
  const lines = payload.lines.map((line) => {
    const found = separate.has(line.alias) ? undefined : replaced.get(line.alias)
    return line.action === 'stock' && found ? { ...line, replaces: found.ids } : line
  })
  const { error } = await writeRpc('mcp_import_receipt', {
    person: owner.userId,
    hid: owner.householdId,
    receipt: { ...payload, lines },
  })
  if (error) {
    console.error('mcp', { tool: 'importar_ticket', reason: error.message })
    const known = Object.keys(MESSAGES).find((key) => error.message.includes(key))
    return fail(known ? MESSAGES[known] : 'No se ha podido guardar.')
  }
  const count = (action: string) => payload.lines.filter((line) => line.action === action).length
  return {
    hecho: true,
    detalle: {
      al_stock: count('stock'),
      ignoradas: count('ignore'),
      saltadas: count('skip'),
      semana_de_compra: week,
      ...(count('skip') > 0 ? { aviso: 'Las saltadas no entran y este ticket no se puede volver a importar.' } : {}),
    },
  }
}

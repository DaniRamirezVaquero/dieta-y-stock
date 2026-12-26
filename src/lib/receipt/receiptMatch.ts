import { addDays, isoWeekday, mondayOf } from '@/lib/dates'
import { foodHasProduct } from '@/lib/foodProducts'
import type { Food } from '@/lib/foods'
import { productGrams, type MercadonaProduct } from '@/lib/mercadonaFormat'
import { normalizeSearch } from '@/lib/text'
import type { ParsedReceipt, ReceiptLine } from './parseReceipt'

export type ReceiptAlias = { alias: string; foodId: string | null; unitGrams: number | null; ignored: boolean }

export type LineDecision =
  // unitGrams es null solo en las líneas a peso (los gramos salen del peso). productId: el producto de Mercadona elegido.
  // household: una cosa de casa, que no lleva gramos.
  | { action: 'stock'; foodId: string; unitGrams: number | null; productId: string | null; household?: boolean }
  | { action: 'ignore' }
  | { action: 'skip' }

export type MatchedLine = {
  // = alias: la clave de la línea en la pantalla y en el diccionario.
  key: string
  line: ReceiptLine
  status: 'new' | 'known' | 'ignored'
  // Solo en las nuevas.
  suggestedFoodId: string | null
  decision: LineDecision
}

export type ImportLine = { alias: string; action: 'stock' | 'ignore' | 'skip'; food_id?: string; unit_grams?: number; quantity?: number; product_id?: string; replaces?: string[] }
export type ImportPayload = { code: string; purchased_on: string; list_week: string; lines: ImportLine[] }

const GRAMS_PER_KG = 1000
const GRAM_DECIMALS = 100
const MIN_WORD_LENGTH = 3
const PREFIX_LENGTH = 4
const SATURDAY = 6
const DAYS_IN_WEEK = 7
const NOISE_WORDS = new Set(['und', 'un', 'g', 'kg', 'l', 'ud'])

// «Q.BURGOS  DESNATADO 6» → «q.burgos desnatado 6»: la clave del diccionario.
export function receiptAlias(description: string): string {
  return normalizeSearch(description).replace(/\s+/g, ' ')
}

function wordsOf(text: string): string[] {
  return normalizeSearch(text)
    .split(/[^a-z0-9ñ]+/)
    .filter((word) => word.length >= MIN_WORD_LENGTH && !/^\d/.test(word) && !NOISE_WORDS.has(word))
}

const prefixOf = (word: string) => word.slice(0, PREFIX_LENGTH)

// Coincidencia por palabras con el catálogo: sin IA, solo una propuesta que la persona confirma.
// Si varios alimentos empatan en puntuación (también tras preferir los de Mercadona), no se propone ninguno.
export function suggestFood(description: string, foods: Food[]): Food | null {
  const words = wordsOf(description)
  if (words.length === 0) return null
  let bestScore = 0
  let best: Food[] = []
  for (const food of foods) {
    const tokens = wordsOf(food.name)
    const score = words.filter((word) => tokens.some((token) => token.startsWith(prefixOf(word)))).length
    if (score === 0 || score < bestScore) continue
    if (score > bestScore) best = []
    bestScore = score
    best.push(food)
  }
  const fromMercadona = best.filter((food) => food.store === 'mercadona')
  const finalists = fromMercadona.length > 0 ? fromMercadona : best
  return finalists.length === 1 ? finalists[0] : null
}

// Gramos de una unidad del ticket: la unidad de compra del alimento, si no su múltiplo de compra.
export function defaultUnitGrams(food: Food): number | null {
  const unit = food.units.find((candidate) => candidate.id === food.purchaseUnitId)
  return unit?.grams ?? food.purchaseStepG ?? null
}

const round2 = (value: number) => Math.round(value * GRAM_DECIMALS) / GRAM_DECIMALS

// Gramos que entran al stock: el peso en las líneas a peso, o unidades × gramos por unidad.
export function lineGrams(line: ReceiptLine, decision: LineDecision): number | null {
  if (decision.action !== 'stock') return null
  // Lo de casa no se pesa: las unidades bastan (la importación no mete stock).
  if (decision.household) return line.count
  if (line.weightKg !== null) return round2(line.weightKg * GRAMS_PER_KG)
  if (decision.unitGrams === null) return null
  return round2(line.count * decision.unitGrams)
}

// suggestions: productos de Mercadona propuestos por línea (clave = alias). Sin ellos, todo funciona como antes.
export function matchReceipt(
  lines: ReceiptLine[],
  aliases: ReceiptAlias[],
  foods: Food[],
  suggestions: ReadonlyMap<string, MercadonaProduct[]> = new Map(),
): MatchedLine[] {
  const byAlias = new Map(aliases.map((alias) => [alias.alias, alias]))
  const byId = new Map(foods.map((food) => [food.id, food]))
  const productId = (food: Food | undefined) => food?.mercadonaProduct?.id ?? null
  const household = (food: Food | undefined) => (food?.household ? { household: true } : {})
  return lines.map((line) => {
    const key = receiptAlias(line.description)
    const known = byAlias.get(key)
    if (known?.ignored) return { key, line, status: 'ignored', suggestedFoodId: null, decision: { action: 'ignore' } }
    if (known?.foodId && byId.has(known.foodId)) {
      return {
        key,
        line,
        status: 'known',
        suggestedFoodId: null,
        decision: { action: 'stock', foodId: known.foodId, unitGrams: known.unitGrams, productId: productId(byId.get(known.foodId)), ...household(byId.get(known.foodId)) },
      }
    }
    const suggestion = suggestFood(line.description, foods)
    if (suggestion) {
      const decision: LineDecision = {
        action: 'stock',
        foodId: suggestion.id,
        unitGrams: line.weightKg === null ? defaultUnitGrams(suggestion) : null,
        productId: productId(suggestion),
        ...household(suggestion),
      }
      return { key, line, status: 'new', suggestedFoodId: suggestion.id, decision }
    }
    // Sin alimento por palabras: si el primer producto propuesto ya está vinculado a un alimento, se propone ese.
    const product = suggestions.get(key)?.[0]
    const linked = product ? foods.find((food) => foodHasProduct(food, product.id)) : undefined
    if (product && linked) {
      const decision: LineDecision = {
        action: 'stock',
        foodId: linked.id,
        unitGrams: line.weightKg === null ? productGrams(product) : null,
        productId: product.id,
        ...household(linked),
      }
      return { key, line, status: 'new', suggestedFoodId: linked.id, decision }
    }
    return { key, line, status: 'new', suggestedFoodId: null, decision: { action: 'skip' } }
  })
}

// Sábado o domingo: compras para la semana que viene; si no, la semana del ticket.
export function defaultListWeek(purchasedOn: string): string {
  const monday = mondayOf(purchasedOn)
  return isoWeekday(purchasedOn) >= SATURDAY ? addDays(monday, DAYS_IN_WEEK) : monday
}

// La otra semana posible de la lista: la anterior al defecto si este es la siguiente a la del ticket, y si no la siguiente.
export function otherListWeek(purchasedOn: string, defaultWeek: string): string {
  return defaultWeek === mondayOf(purchasedOn) ? addDays(defaultWeek, DAYS_IN_WEEK) : mondayOf(purchasedOn)
}

// Qué parte de las líneas no pide ninguna decisión (ya conocidas o ya ignoradas).
export function recognizedShare(matched: MatchedLine[]): number {
  if (matched.length === 0) return 0
  return matched.filter((line) => line.status !== 'new').length / matched.length
}

// Una decisión «stock» sin gramos válidos no llega aquí: la pantalla lo impide antes.
export function importPayload(
  receipt: Pick<ParsedReceipt, 'code' | 'purchasedOn'>,
  matched: MatchedLine[],
  decisions: ReadonlyMap<string, LineDecision>,
  listWeek: string,
): ImportPayload {
  const lines = matched.map((entry): ImportLine => {
    const decision = decisions.get(entry.key) ?? entry.decision
    if (decision.action !== 'stock') return { alias: entry.key, action: decision.action }
    return {
      alias: entry.key,
      action: 'stock',
      food_id: decision.foodId,
      ...(decision.unitGrams !== null ? { unit_grams: decision.unitGrams } : {}),
      quantity: lineGrams(entry.line, decision) ?? 0,
      ...(decision.productId !== null ? { product_id: decision.productId } : {}),
    }
  })
  return { code: receipt.code, purchased_on: receipt.purchasedOn, list_week: listWeek, lines }
}

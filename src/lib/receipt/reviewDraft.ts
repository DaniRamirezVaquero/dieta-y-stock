import { foodHasProduct } from '@/lib/foodProducts'
import type { Food } from '@/lib/foods'
import { productGrams, type MercadonaProduct } from '@/lib/mercadonaFormat'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import type { ParsedReceipt } from './parseReceipt'
import { lineGrams, type LineDecision, type MatchedLine } from './receiptMatch'

// Tope de gramos de una línea (el de add_stock) y de una unidad (el de import_receipt).
export const MAX_GRAMS = 100000
export const MAX_UNIT_GRAMS = 50000
export const NOT_CHOSEN = ''

// Lo que la persona va decidiendo en una línea: el alimento y los gramos por unidad como texto escrito.
export type LineDraft = {
  action: 'stock' | 'ignore' | 'skip'
  foodId: string
  gramsText: string
  // Producto de Mercadona elegido (null = ninguno): decide los gramos y, si está vinculado a un alimento, el alimento.
  productId: string | null
  // El producto lo eligió la persona con el buscador o una propuesta (true), en vez de venir del alimento sugerido.
  productChosen: boolean
  // Se muestra abierta (con el alimento y los gramos a la vista): lo que falta por decidir, lo que tiene error y lo que se abre con «Cambiar».
  editing: boolean
  // El alimento elegido es una cosa de casa: no se piden gramos.
  household?: boolean
}

// «missing»: faltan los gramos de una unidad; «invalid»: hay gramos pero no valen.
export type LineProblem = { kind: 'missing' | 'invalid'; message: string }

const MISSING_GRAMS = 'Escribe cuánto pesa una unidad, por ejemplo 450.'
const euros = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })

// La decisión que el borrador representa; null si es un alimento sin gramos válidos (la pantalla lo marca).
export function decisionOf(entry: MatchedLine, draft: LineDraft): LineDecision | null {
  if (draft.action !== 'stock') return { action: draft.action }
  if (draft.household) return { action: 'stock', foodId: draft.foodId, unitGrams: null, productId: draft.productId, household: true }
  if (entry.line.weightKg !== null) return { action: 'stock', foodId: draft.foodId, unitGrams: null, productId: draft.productId }
  const unitGrams = parseDecimal(draft.gramsText)
  return unitGrams === null || unitGrams <= 0 ? null : { action: 'stock', foodId: draft.foodId, unitGrams, productId: draft.productId }
}

export function initialDraft(entry: MatchedLine): LineDraft {
  const { decision } = entry
  const draft: LineDraft = {
    action: decision.action,
    foodId: decision.action === 'stock' ? decision.foodId : NOT_CHOSEN,
    gramsText: decision.action === 'stock' && decision.unitGrams !== null ? String(decision.unitGrams) : '',
    productId: decision.action === 'stock' ? decision.productId : null,
    productChosen: false,
    editing: false,
    ...(decision.action === 'stock' && decision.household ? { household: true } : {}),
  }
  // Una línea nueva se abre salvo que venga sugerida con gramos que valen: entonces basta con confirmarla.
  return { ...draft, editing: entry.status === 'new' && !(draft.action === 'stock' && decisionOf(entry, draft)) }
}

// Elegir un producto de Mercadona: pone los gramos por unidad (salvo en líneas a peso, donde manda el peso, y en
// productos sin peso como los huevos) y, si hay un alimento vinculado a ese producto, lo elige.
export function chooseProduct(entry: MatchedLine, draft: LineDraft, product: MercadonaProduct, foods: readonly Food[]): LineDraft {
  const grams = entry.line.weightKg === null ? productGrams(product) : null
  const linked = foods.find((food) => foodHasProduct(food, product.id))
  return {
    ...draft,
    productId: product.id,
    productChosen: true,
    gramsText: grams === null ? draft.gramsText : String(grams),
    ...(linked ? { action: 'stock' as const, foodId: linked.id, household: linked.household === true } : {}),
  }
}

// El producto que queda al cambiar el alimento de una línea: el del alimento nuevo si lo tiene; si no, solo el que la
// persona eligió a mano. El que venía del alimento sugerido antes no se arrastra: vincularía un producto ajeno.
export function productAfterFoodChange(draft: LineDraft, chosen: Food): string | null {
  return chosen.mercadonaProduct?.id ?? (draft.productChosen ? draft.productId : null)
}

export function lineProblem(entry: MatchedLine, draft: LineDraft): LineProblem | null {
  if (draft.action !== 'stock') return null
  const decision = decisionOf(entry, draft)
  if (!decision) return { kind: 'missing', message: MISSING_GRAMS }
  if (draft.household) return null
  if (decision.action === 'stock' && decision.unitGrams !== null) {
    if (decision.unitGrams > MAX_UNIT_GRAMS) {
      return { kind: 'invalid', message: `Una unidad no puede pesar más de ${formatNumber(MAX_UNIT_GRAMS)} g.` }
    }
    if (Math.round(decision.unitGrams * 10) / 10 !== decision.unitGrams) {
      return { kind: 'invalid', message: 'Usa como mucho un decimal, por ejemplo 450,5.' }
    }
  }
  const grams = lineGrams(entry.line, decision)
  if (grams === null || grams <= 0 || grams > MAX_GRAMS) {
    return { kind: 'invalid', message: `El total de la línea tiene que estar entre 0 y ${formatNumber(MAX_GRAMS)} g: revisa los gramos.` }
  }
  return null
}

// «Faltan los gramos de 2 líneas» si solo falta eso; si no, «Revisa 2 líneas».
export function errorSummary(problems: LineProblem[]): string | null {
  if (problems.length === 0) return null
  const lines = problems.length === 1 ? '1 línea' : `${problems.length} líneas`
  return problems.every((problem) => problem.kind === 'missing') ? `Faltan los gramos de ${lines}.` : `Revisa ${lines}.`
}

// Avisos concretos sobre la lectura del ticket; vacío si todo cuadra.
export function receiptWarnings(receipt: ParsedReceipt): string[] {
  const warnings: string[] = []
  if (!receipt.totalMatches) {
    const sum = receipt.lines.reduce((total, line) => total + line.amountCents, 0)
    const gap = Math.abs(receipt.totalCents - sum)
    warnings.push(
      gap === 0
        ? 'No hemos podido comprobar el total del ticket: puede faltar alguna línea.'
        : `El total no cuadra por ${euros.format(gap / 100)}: puede faltar alguna línea.`,
    )
  }
  const unreadable = receipt.unreadable.length
  if (unreadable > 0) warnings.push(`No hemos podido leer ${unreadable === 1 ? '1 línea' : `${unreadable} líneas`} del ticket.`)
  return warnings
}

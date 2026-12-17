import { describe, expect, it } from 'vitest'
import type { ParsedReceipt, ReceiptLine } from './parseReceipt'
import type { MatchedLine } from './receiptMatch'
import type { Food } from '@/lib/foods'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { chooseProduct, errorSummary, initialDraft, lineProblem, productAfterFoodChange, receiptWarnings, type LineDraft } from './reviewDraft'

const unitLine: ReceiptLine = { description: 'ATUN', count: 2, weightKg: null, amountCents: 840 }
const weighedLine: ReceiptLine = { description: 'PLATANO', count: 1, weightKg: 0.8, amountCents: 179 }

function entry(line: ReceiptLine, extra: Partial<MatchedLine> = {}): MatchedLine {
  return { key: line.description.toLowerCase(), line, status: 'new', suggestedFoodId: null, decision: { action: 'skip' }, ...extra }
}

const draft = (gramsText: string, extra: Partial<LineDraft> = {}): LineDraft => ({ action: 'stock', foodId: 'f', gramsText, productId: null, productChosen: false, editing: true, ...extra })

describe('lineProblem', () => {
  it('no hay problema en una línea saltada o con gramos válidos', () => {
    expect(lineProblem(entry(unitLine), draft('', { action: 'skip' }))).toBeNull()
    expect(lineProblem(entry(unitLine), draft('52'))).toBeNull()
    expect(lineProblem(entry(unitLine), draft('450,5'))).toBeNull()
    expect(lineProblem(entry(weighedLine), draft(''))).toBeNull()
  })

  it('sin gramos por unidad dice cuánto pesa una unidad', () => {
    expect(lineProblem(entry(unitLine), draft(''))).toEqual({ kind: 'missing', message: 'Escribe cuánto pesa una unidad, por ejemplo 450.' })
    expect(lineProblem(entry(unitLine), draft('0'))?.kind).toBe('missing')
  })

  it('una unidad no pasa de 50000 g (lo que acepta el servidor)', () => {
    expect(lineProblem(entry({ ...unitLine, count: 1 }), draft('50000'))).toBeNull()
    expect(lineProblem(entry(unitLine), draft('50001'))).toEqual({
      kind: 'invalid',
      message: 'Una unidad no puede pesar más de 50000 g.',
    })
  })

  it('admite como mucho un decimal', () => {
    expect(lineProblem(entry(unitLine), draft('450,55'))).toEqual({
      kind: 'invalid',
      message: 'Usa como mucho un decimal, por ejemplo 450,5.',
    })
  })

  it('el total de la línea no pasa de 100000 g', () => {
    expect(lineProblem(entry({ ...unitLine, count: 3 }), draft('40000'))?.kind).toBe('invalid')
  })
})

describe('initialDraft', () => {
  it('una línea nueva sugerida con gramos queda compacta; sin gramos o sin sugerencia, abierta', () => {
    const suggested = entry(unitLine, { suggestedFoodId: 'f', decision: { action: 'stock', foodId: 'f', unitGrams: 52, productId: null } })
    expect(initialDraft(suggested)).toMatchObject({ action: 'stock', gramsText: '52', editing: false })
    const noGrams = entry(unitLine, { suggestedFoodId: 'f', decision: { action: 'stock', foodId: 'f', unitGrams: null, productId: null } })
    expect(initialDraft(noGrams).editing).toBe(true)
    expect(initialDraft(entry(unitLine)).editing).toBe(true)
    const weighed = entry(weighedLine, { decision: { action: 'stock', foodId: 'f', unitGrams: null, productId: null } })
    expect(initialDraft(weighed).editing).toBe(false)
  })

  it('una línea conocida empieza compacta', () => {
    const known = entry(unitLine, { status: 'known', decision: { action: 'stock', foodId: 'f', unitGrams: 52, productId: null } })
    expect(initialDraft(known).editing).toBe(false)
  })
})

describe('errorSummary', () => {
  it('cuenta las líneas con problema', () => {
    expect(errorSummary([])).toBeNull()
    expect(errorSummary([{ kind: 'missing', message: 'x' }])).toBe('Faltan los gramos de 1 línea.')
    expect(errorSummary([{ kind: 'missing', message: 'x' }, { kind: 'missing', message: 'x' }])).toBe('Faltan los gramos de 2 líneas.')
    expect(errorSummary([{ kind: 'missing', message: 'x' }, { kind: 'invalid', message: 'y' }])).toBe('Revisa 2 líneas.')
  })
})

describe('receiptWarnings', () => {
  const base: ParsedReceipt = { code: 'C', purchasedOn: '2026-10-24', totalCents: 1024, lines: [unitLine, weighedLine], totalMatches: true, unreadable: [] }

  it('no avisa si todo cuadra', () => {
    expect(receiptWarnings(base)).toEqual([])
  })

  it('dice por cuánto no cuadra y cuántas líneas no se leyeron', () => {
    const [mismatch, unreadable] = receiptWarnings({ ...base, totalMatches: false, unreadable: ['A'] })
    expect(mismatch).toMatch(/^El total no cuadra por 0,05\s€: puede faltar alguna línea\.$/)
    expect(unreadable).toBe('No hemos podido leer 1 línea del ticket.')
  })

  it('si no se pudo leer el total lo dice', () => {
    expect(receiptWarnings({ ...base, totalCents: 1019, totalMatches: false })).toEqual([
      'No hemos podido comprobar el total del ticket: puede faltar alguna línea.',
    ])
  })
})

const PRODUCT: MercadonaProduct = {
  id: '2787', name: 'Filetes pechuga de pollo', packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg', unitSize: 0.52,
  totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: true, isPack: false, ean: null, categoryId: null,
}
const EGGS: MercadonaProduct = { ...PRODUCT, id: '30167', sizeFormat: 'ud', unitSize: 24 }
const foodWith = (id: string, product: MercadonaProduct | null) => ({ id, mercadonaProduct: product }) as unknown as Food

describe('chooseProduct', () => {
  const open = draft('', { action: 'skip', foodId: '' })

  it('pone el producto y los gramos por unidad', () => {
    expect(chooseProduct(entry(unitLine), open, PRODUCT, [])).toMatchObject({ productId: '2787', gramsText: '520', action: 'skip' })
  })

  it('con un alimento vinculado a ese producto, lo elige y pasa a stock', () => {
    const result = chooseProduct(entry(unitLine), open, PRODUCT, [foodWith('otro', null), foodWith('pollo', PRODUCT)])
    expect(result).toMatchObject({ action: 'stock', foodId: 'pollo', productId: '2787', gramsText: '520' })
  })

  it('sin vínculo mantiene el alimento ya elegido', () => {
    const chosen = draft('450', { foodId: 'mio' })
    expect(chooseProduct(entry(unitLine), chosen, PRODUCT, [])).toMatchObject({ foodId: 'mio', action: 'stock', gramsText: '520' })
  })

  it('en una línea a peso no cambia los gramos', () => {
    expect(chooseProduct(entry(weighedLine), draft('7'), PRODUCT, []).gramsText).toBe('7')
  })

  it('un producto sin peso (huevos) deja los gramos como estaban', () => {
    expect(chooseProduct(entry(unitLine), draft('60'), EGGS, []).gramsText).toBe('60')
  })

  it('decisionOf lleva el producto elegido a la decisión', async () => {
    const { decisionOf } = await import('./reviewDraft')
    const chosen = chooseProduct(entry(unitLine), draft(''), PRODUCT, [])
    expect(decisionOf(entry(unitLine), chosen)).toEqual({ action: 'stock', foodId: 'f', unitGrams: 520, productId: '2787' })
    expect(decisionOf(entry(weighedLine), chosen)).toMatchObject({ unitGrams: null, productId: '2787' })
  })
})

describe('productAfterFoodChange (C1: no arrastrar un producto ajeno)', () => {
  const suggestedDraft = (extra: Partial<LineDraft> = {}) => draft('520', { foodId: 'sugerido', productId: '2787', productChosen: false, ...extra })

  it('el producto que venía del alimento sugerido no pasa a un alimento sin vínculo', () => {
    expect(productAfterFoodChange(suggestedDraft(), foodWith('otro', null))).toBeNull()
  })

  it('un producto elegido a mano se conserva al cambiar a un alimento sin vínculo', () => {
    expect(productAfterFoodChange(suggestedDraft({ productChosen: true }), foodWith('otro', null))).toBe('2787')
  })

  it('si el alimento nuevo ya tiene producto, ese manda aunque se hubiera elegido otro', () => {
    expect(productAfterFoodChange(suggestedDraft({ productChosen: true }), foodWith('otro', EGGS))).toBe('30167')
  })

  it('el borrador inicial con producto del alimento sugerido no cuenta como elegido', () => {
    const suggested = entry(unitLine, {
      suggestedFoodId: 'pollo',
      decision: { action: 'stock', foodId: 'pollo', unitGrams: 520, productId: '2787' },
    })
    expect(initialDraft(suggested)).toMatchObject({ productId: '2787', productChosen: false })
  })

  it('chooseProduct marca el producto como elegido', () => {
    expect(chooseProduct(entry(unitLine), draft(''), PRODUCT, [])).toMatchObject({ productChosen: true })
  })
})

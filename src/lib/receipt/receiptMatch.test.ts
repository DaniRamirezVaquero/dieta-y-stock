import { describe, expect, it } from 'vitest'
import type { Food } from '@/lib/foods'
import ticket from './fixtures/mercadona-2026-10-24.txt?raw'
import { parseReceipt, type ReceiptLine } from './parseReceipt'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import {
  defaultListWeek,
  defaultUnitGrams,
  importPayload,
  lineGrams,
  matchReceipt,
  otherListWeek,
  receiptAlias,
  recognizedShare,
  suggestFood,
  type LineDecision,
  type ReceiptAlias,
} from './receiptMatch'
import { initialDraft, lineProblem } from './reviewDraft'

function food(id: string, name: string, extra: Partial<Food> = {}): Food {
  return {
    id,
    name,
    category: 'protein',
    kcal: 100,
    protein: 10,
    carbs: 0,
    fat: 1,
    store: 'mercadona',
    location: 'fridge',
    isStaple: false,
    keeping: 'freezes',
    stockMode: 'weighed',
    openDays: null,
    thawNeeded: true,
    openedLocation: null,
    household: false,
    maxServingG: null,
    mainKind: null,
    portionStepG: null,
    portionUnitId: null,
    purchaseStepG: null,
    purchaseUnitId: null,
    mercadonaProduct: null,
    units: [],
    ...extra,
  }
}

const FOODS = [
  food('pollo', 'Pechuga de pollo', { store: 'butcher' }),
  food('atun', 'Atún al natural', { units: [{ id: 'lata', name: 'lata', grams: 52 }], purchaseUnitId: 'lata' }),
  food('gambas', 'Gambas peladas', { location: 'freezer' }),
  food('canonigos', 'Canónigos'),
  food('pan', 'Pan de molde', { purchaseStepG: 450 }),
]

const SEED_ALIASES: ReceiptAlias[] = [
  { alias: 'pechuga 2 und', foodId: 'pollo', unitGrams: 450, ignored: false },
  { alias: 'atun claro natural', foodId: 'atun', unitGrams: 52, ignored: false },
  { alias: 'higienico doble roll', foodId: null, unitGrams: null, ignored: true },
]

const receipt = (() => {
  const result = parseReceipt(ticket)
  if (result.error) throw new Error(result.error.message)
  return result.data
})()
const lineOf = (description: string): ReceiptLine => {
  const found = receipt.lines.find((candidate) => candidate.description === description)
  if (!found) throw new Error(description)
  return found
}

describe('receiptAlias', () => {
  it('normaliza tildes, mayúsculas y espacios', () => {
    expect(receiptAlias('Q.BURGOS  DESNATADO 6')).toBe('q.burgos desnatado 6')
    expect(receiptAlias('CANÓNIGOS')).toBe('canonigos')
  })
})

describe('suggestFood', () => {
  it('propone el alimento que comparte palabras', () => {
    expect(suggestFood('GAMBA PELADA CRUDA', FOODS)?.id).toBe('gambas')
    expect(suggestFood('CANÓNIGOS', FOODS)?.id).toBe('canonigos')
    expect(suggestFood('ATUN CLARO NATURAL', FOODS)?.id).toBe('atun')
  })

  it('no propone nada si no hay coincidencia o solo hay ruido', () => {
    expect(suggestFood('POVIDONA YODADA', FOODS)).toBeNull()
    expect(suggestFood('2 UND 6 G', FOODS)).toBeNull()
  })

  it('en un empate gana el de Mercadona si es el único', () => {
    const butcher = food('a', 'Pechuga pavo', { store: 'butcher' })
    const shop = food('b', 'Pechuga de pavo asada')
    expect(suggestFood('PECHUGA PAVO 92%', [butcher, shop])?.id).toBe('b')
  })

  it('no propone nada si siguen empatados varios (no gana el nombre más corto)', () => {
    expect(suggestFood('PECHUGA 2 UND', [food('c', 'Pechuga de pollo', { store: 'butcher' }), food('d', 'Pechuga de pavo', { store: 'butcher' })])).toBeNull()
    expect(suggestFood('PECHUGA', [food('e', 'Pechuga larga'), food('f', 'Pechuga')])).toBeNull()
    expect(suggestFood('PECHUGA 2 UND', [...FOODS, food('pavo', 'Pechuga de pavo', { store: 'butcher' })])).toBeNull()
  })
})

describe('defaultUnitGrams y lineGrams', () => {
  it('sale de la unidad de compra y, si no, del múltiplo', () => {
    expect(defaultUnitGrams(FOODS[1])).toBe(52)
    expect(defaultUnitGrams(FOODS[4])).toBe(450)
    expect(defaultUnitGrams(FOODS[0])).toBeNull()
  })

  it('multiplica unidades por gramos o usa el peso', () => {
    const decision: LineDecision = { action: 'stock', foodId: 'atun', unitGrams: 52, productId: null }
    expect(lineGrams(lineOf('ATUN CLARO NATURAL'), decision)).toBe(104)
    const weighed: ReceiptLine = { description: 'PLATANO', count: 1, weightKg: 0.856, amountCents: 179 }
    expect(lineGrams(weighed, { action: 'stock', foodId: 'x', unitGrams: null, productId: null })).toBe(856)
  })

  it('no da gramos si no hay decisión de stock o falta el dato', () => {
    expect(lineGrams(lineOf('CANÓNIGOS'), { action: 'skip' })).toBeNull()
    expect(lineGrams(lineOf('CANÓNIGOS'), { action: 'stock', foodId: 'canonigos', unitGrams: null, productId: null })).toBeNull()
  })
})

describe('matchReceipt', () => {
  const matched = matchReceipt(receipt.lines, SEED_ALIASES, FOODS)
  const byKey = (key: string) => matched.find((entry) => entry.key === key)

  it('reconoce lo aprendido y lo ignorado', () => {
    expect(byKey('pechuga 2 und')).toMatchObject({ status: 'known', decision: { action: 'stock', foodId: 'pollo', unitGrams: 450 } })
    expect(byKey('higienico doble roll')).toMatchObject({ status: 'ignored', decision: { action: 'ignore' } })
  })

  it('las nuevas llevan la sugerencia y sus gramos propuestos', () => {
    expect(byKey('gamba pelada cruda')).toMatchObject({ status: 'new', suggestedFoodId: 'gambas', decision: { action: 'stock', foodId: 'gambas' } })
    expect(byKey('povidona yodada')).toMatchObject({ status: 'new', suggestedFoodId: null, decision: { action: 'skip' } })
  })

  it('un alias cuyo alimento ya no existe vuelve a salir como nueva', () => {
    const orphan: ReceiptAlias[] = [{ alias: 'pechuga 2 und', foodId: 'borrado', unitGrams: 450, ignored: false }]
    expect(matchReceipt([lineOf('PECHUGA 2 UND')], orphan, FOODS)[0].status).toBe('new')
  })

  it('en una línea a peso no propone gramos por unidad', () => {
    const weighed: ReceiptLine = { description: 'CANÓNIGOS', count: 1, weightKg: 0.2, amountCents: 100 }
    expect(matchReceipt([weighed], [], FOODS)[0].decision).toEqual({ action: 'stock', foodId: 'canonigos', unitGrams: null, productId: null })
  })

  it('un ticket sin alias reconoce 0 % y, aprendido, todo', () => {
    expect(recognizedShare(matched)).toBeLessThan(0.2)
    expect(recognizedShare([])).toBe(0)
    const learned: ReceiptAlias[] = matched.map((entry) => ({
      alias: entry.key,
      foodId: entry.decision.action === 'stock' ? entry.decision.foodId : null,
      unitGrams: entry.decision.action === 'stock' ? entry.decision.unitGrams : null,
      ignored: entry.decision.action !== 'stock',
    }))
    expect(recognizedShare(matchReceipt(receipt.lines, learned, FOODS))).toBe(1)
  })
})

describe('listas de la compra', () => {
  it('el sábado y el domingo pasan a la semana siguiente; entre semana, la del ticket', () => {
    expect(defaultListWeek('2026-10-24')).toBe('2026-10-26')
    expect(defaultListWeek('2026-10-25')).toBe('2026-10-26')
    expect(defaultListWeek('2026-10-21')).toBe('2026-10-19')
  })

  it('la otra opción es la contraria', () => {
    expect(otherListWeek('2026-10-24', '2026-10-26')).toBe('2026-10-19')
    expect(otherListWeek('2026-10-21', '2026-10-19')).toBe('2026-10-26')
  })
})

const PRODUCT: MercadonaProduct = {
  id: '2787', name: 'Filetes pechuga de pollo', packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg', unitSize: 0.52,
  totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: true, isPack: false, ean: null, categoryId: null,
}

describe('matchReceipt con productos de Mercadona', () => {
  const linkedFoods = [food('pechu', 'Zzz Alimento', { mercadonaProduct: PRODUCT }), food('otro', 'Otro')]
  const line: ReceiptLine = { description: 'FILETE RARO 2 UND', count: 2, weightKg: null, amountCents: 500 }

  it('una línea nueva sin alimento por palabras propone el alimento vinculado al primer producto', () => {
    const [entry] = matchReceipt([line], [], linkedFoods, new Map([['filete raro 2 und', [PRODUCT]]]))
    expect(entry).toMatchObject({
      status: 'new',
      suggestedFoodId: 'pechu',
      decision: { action: 'stock', foodId: 'pechu', unitGrams: 520, productId: '2787' },
    })
  })

  it('también reconoce un producto que solo «también sirve» a un alimento (fase 34 C)', () => {
    const other = { ...PRODUCT, id: '3724', name: 'Pechugas enteras' }
    const foods = [food('pechu', 'Zzz Alimento', { mercadonaProduct: PRODUCT, extraProducts: [other] }), food('otro', 'Otro')]
    const [entry] = matchReceipt([line], [], foods, new Map([['filete raro 2 und', [other]]]))
    expect(entry).toMatchObject({ status: 'new', suggestedFoodId: 'pechu', decision: { action: 'stock', foodId: 'pechu', productId: '3724' } })
  })

  it('en una línea a peso no propone gramos por unidad', () => {
    const weighed: ReceiptLine = { description: 'FILETE RARO', count: 1, weightKg: 0.5, amountCents: 100 }
    const [entry] = matchReceipt([weighed], [], linkedFoods, new Map([['filete raro', [PRODUCT]]]))
    expect(entry.decision).toMatchObject({ foodId: 'pechu', unitGrams: null })
  })

  it('sin alimento vinculado a la propuesta no propone nada', () => {
    const [entry] = matchReceipt([line], [], [food('otro', 'Otro')], new Map([['filete raro 2 und', [PRODUCT]]]))
    expect(entry.decision).toEqual({ action: 'skip' })
  })

  it('una línea conocida o sugerida por palabras lleva el producto vinculado a su alimento', () => {
    const known = matchReceipt([lineOf('PECHUGA 2 UND')], [{ alias: 'pechuga 2 und', foodId: 'pechu', unitGrams: 450, ignored: false }], linkedFoods)
    expect(known[0].decision).toMatchObject({ productId: '2787' })
    const byWords = matchReceipt([{ description: 'ZZZ ALIMENTO', count: 1, weightKg: null, amountCents: 100 }], [], linkedFoods)
    expect(byWords[0].decision).toMatchObject({ foodId: 'pechu', productId: '2787' })
  })
})

describe('importPayload', () => {
  const lines = [lineOf('PECHUGA 2 UND'), lineOf('HIGIENICO DOBLE ROLL'), lineOf('POVIDONA YODADA')]
  const matched = matchReceipt(lines, SEED_ALIASES, FOODS)

  it('manda snake_case y solo los campos de cada acción', () => {
    const payload = importPayload(receipt, matched, new Map(), '2026-10-26')
    expect(payload).toEqual({
      code: '0000-000-000001',
      purchased_on: '2026-10-24',
      list_week: '2026-10-26',
      lines: [
        { alias: 'pechuga 2 und', action: 'stock', food_id: 'pollo', unit_grams: 450, quantity: 450 },
        { alias: 'higienico doble roll', action: 'ignore' },
        { alias: 'povidona yodada', action: 'skip' },
      ],
    })
  })

  it('incluye product_id solo si hay producto', () => {
    const withProduct = new Map<string, LineDecision>([
      ['pechuga 2 und', { action: 'stock', foodId: 'pollo', unitGrams: 520, productId: '2787' }],
    ])
    const payload = importPayload(receipt, matched, withProduct, '2026-10-26')
    expect(payload.lines[0]).toEqual({
      alias: 'pechuga 2 und', action: 'stock', food_id: 'pollo', unit_grams: 520, quantity: 520, product_id: '2787',
    })
    expect('product_id' in importPayload(receipt, matched, new Map(), '2026-10-26').lines[0]).toBe(false)
  })

  it('las decisiones de la persona mandan sobre las iniciales', () => {
    const decisions = new Map<string, LineDecision>([['pechuga 2 und', { action: 'ignore' }]])
    expect(importPayload(receipt, matched, decisions, '2026-10-26').lines[0]).toEqual({ alias: 'pechuga 2 und', action: 'ignore' })
  })

  it('en una línea a peso no manda unit_grams', () => {
    const weighed: ReceiptLine = { description: 'PLATANO', count: 1, weightKg: 0.856, amountCents: 179 }
    const entry = matchReceipt([weighed], [], [food('platano', 'Plátano')])
    expect(importPayload(receipt, entry, new Map(), '2026-10-26').lines[0]).toEqual({
      alias: 'platano',
      action: 'stock',
      food_id: 'platano',
      quantity: 856,
    })
  })
})

describe('cosas de casa en el ticket', () => {
  const paper = food('papel', 'Papel higiénico', { household: true, stockMode: 'presence' })
  const line: ReceiptLine = { description: 'PAPEL HIGIENICO', count: 2, weightKg: null, amountCents: 600 }

  it('empareja sin pedir gramos y manda las unidades', () => {
    const matched = matchReceipt([line], [], [paper])
    expect(matched[0].decision).toMatchObject({ action: 'stock', foodId: 'papel', household: true })
    const draft = initialDraft(matched[0])
    expect(draft.editing).toBe(false)
    expect(lineProblem(matched[0], draft)).toBeNull()
    const payload = importPayload({ code: 'x', purchasedOn: '2026-10-24' }, matched, new Map(), '2026-10-19')
    expect(payload.lines[0]).toEqual({ alias: matched[0].key, action: 'stock', food_id: 'papel', quantity: 2 })
  })
})

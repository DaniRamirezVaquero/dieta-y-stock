import { describe, expect, it } from 'vitest'
import { FOODS, makeFood } from '@/test/dayFixtures'
import type { StockItem } from './stock'
import { reviewChanges, reviewSections, reviewStep, stepQuantity } from './stockReview'

function item(extra: Partial<StockItem> = {}): StockItem {
  return {
    id: 's1',
    foodId: FOODS.pollo.id,
    dishId: null,
    location: 'fridge',
    openedOn: null,
    listWeek: null,
    createdAt: '2026-11-01T10:00:00Z',
    quantity: 500,
    ...extra,
  }
}

describe('reviewStep', () => {
  it('un plato preparado se mueve de ración en ración', () => {
    expect(reviewStep(item({ foodId: null, dishId: 'd1', quantity: 3 }), undefined)).toBe(1)
  })

  it('usa la unidad de ración o de compra del alimento', () => {
    expect(reviewStep(item({ foodId: FOODS.huevo.id }), FOODS.huevo)).toBe(60)
    const lata = makeFood('f-atun', 'Atún', 100, 24, 0, 1, {
      units: [{ id: 'u-lata', name: 'lata', grams: 80 }],
      purchaseUnitId: 'u-lata',
    })
    expect(reviewStep(item({ foodId: lata.id }), lata)).toBe(80)
  })

  it('sin unidad usa el múltiplo de compra y, si tampoco, 50 g', () => {
    const carne = makeFood('f-carne', 'Carne', 200, 20, 0, 10, { purchaseStepG: 250 })
    expect(reviewStep(item({ foodId: carne.id }), carne)).toBe(250)
    expect(reviewStep(item(), FOODS.pollo)).toBe(50)
  })

  it('lo que va a ojo por envase no tiene −/+: solo «Se acabó»', () => {
    const leche = makeFood('f-leche', 'Leche', 47, 3, 5, 2, { stockMode: 'by_pack', purchaseStepG: 1000 })
    expect(reviewStep(item({ foodId: leche.id }), leche)).toBeNull()
  })

  it('un alimento que ya no existe no tiene −/+', () => {
    expect(reviewStep(item({ foodId: 'borrado' }), undefined)).toBeNull()
  })
})

describe('stepQuantity', () => {
  it('suma y resta exactamente el paso, sin saltar a un múltiplo (#345)', () => {
    expect(stepQuantity(120, 50, -1, false)).toBe(70)
    expect(stepQuantity(120, 50, 1, false)).toBe(170)
    expect(stepQuantity(150, 80, -1, false)).toBe(70)
    expect(stepQuantity(150, 80, 1, false)).toBe(230)
  })

  it('al bajar, un resto de menos de 1 g por redondeos de la unidad queda en 0', () => {
    expect(stepQuantity(100, 33.33, -1, false)).toBe(66.67)
    expect(stepQuantity(33.34, 33.33, -1, false)).toBe(0)
    // 500 g en 24 unidades de 20,8 g: tras 23 toques quedan 21,6 g y el último deja 0,8 g.
    expect(stepQuantity(21.6, 20.8, -1, false)).toBe(0)
    expect(stepQuantity(0, 0.3, 1, false)).toBe(0.3)
    expect(stepQuantity(0.6, 0.3, -1, false)).toBe(0.3)
  })

  it('no baja de 0 ni pasa del máximo', () => {
    expect(stepQuantity(30, 50, -1, false)).toBe(0)
    expect(stepQuantity(0, 50, -1, false)).toBe(0)
    expect(stepQuantity(99999, 50, 1, false)).toBe(100000)
    expect(stepQuantity(100, 1, 1, true)).toBe(100)
  })

  it('las raciones de un plato son enteras', () => {
    expect(stepQuantity(3, 1, -1, true)).toBe(2)
    expect(stepQuantity(3, 1, 1, true)).toBe(4)
  })
})

describe('reviewChanges', () => {
  const items = [item({ id: 'a', quantity: 500 }), item({ id: 'b', quantity: 200 }), item({ id: 'c', quantity: 100 })]

  it('bajar es consumido y subir es ajuste', () => {
    const draft = new Map([
      ['a', 300],
      ['b', 250],
    ])
    expect(reviewChanges(items, draft)).toEqual([
      { itemId: 'a', quantity: 300, reason: 'consume' },
      { itemId: 'b', quantity: 250, reason: 'adjust' },
    ])
  })

  it('«Se acabó» es consumir hasta 0', () => {
    expect(reviewChanges(items, new Map([['c', 0]]))).toEqual([{ itemId: 'c', quantity: 0, reason: 'consume' }])
  })

  it('lo que no cambia, y lo que ya no existe, no se guarda', () => {
    const draft = new Map([
      ['a', 500],
      ['zzz', 10],
    ])
    expect(reviewChanges(items, draft)).toEqual([])
  })
})

describe('reviewSections', () => {
  const names: Record<string, string> = { a: 'Tomate', b: 'Arroz', c: 'Lentejas', d: 'Huevo', e: 'Merluza', f: 'Leche', g: 'Pasta' }
  const nameOf = (stock: StockItem) => names[stock.id]
  const items = [
    item({ id: 'a', openedOn: '2026-11-05' }),
    item({ id: 'b', location: 'pantry' }),
    item({ id: 'c', foodId: null, dishId: 'd1', quantity: 3, createdAt: '2026-11-04T10:00:00Z' }),
    item({ id: 'd' }),
    item({ id: 'e', location: 'freezer' }),
    item({ id: 'f', openedOn: '2026-11-01', location: 'pantry' }),
    item({ id: 'g', foodId: null, dishId: 'd2', quantity: 2, createdAt: '2026-11-02T10:00:00Z' }),
  ]
  const ids = (list: StockItem[]) => list.map((stock) => stock.id)

  it('con «todo» entran los tres sitios, con los abiertos más antiguos primero', () => {
    const sections = reviewSections(items, 'all', nameOf)
    expect(ids(sections.opened)).toEqual(['f', 'a'])
    expect(ids(sections.prepared)).toEqual(['g', 'c'])
    expect(ids(sections.closed)).toEqual(['b', 'd', 'e'])
  })

  it('con un sitio solo deja los de ese sitio', () => {
    const sections = reviewSections(items, 'pantry', nameOf)
    expect(ids(sections.opened)).toEqual(['f'])
    expect(ids(sections.closed)).toEqual(['b'])
    expect(sections.prepared).toEqual([])
  })
})

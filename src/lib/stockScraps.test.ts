import { describe, expect, it, vi } from 'vitest'
import { isScrap, scrapGroups, type StockScrap } from '@/lib/stockScraps'
import { makeFood } from '@/test/dayFixtures'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const meat = makeFood('f-meat', 'Contramuslo', 120, 20, 0, 4)
const can = makeFood('f-can', 'Atún', 100, 23, 0, 1, { units: [{ id: 'lata', name: 'lata', grams: 60 }], openUnitId: 'lata' })
const cheese = makeFood('f-cheese', 'Quesito', 200, 10, 3, 15, { units: [{ id: 'q', name: 'quesito', grams: 15.63 }] })
const foods = new Map([meat, can, cheese].map((food) => [food.id, food]))

describe('isScrap', () => {
  it('es un resto hasta un cuarto justo de lo gastado', () => {
    expect(isScrap(100, 400, meat)).toBe(true)
    expect(isScrap(101, 400, meat)).toBe(false)
  })

  it('ni medio gramo ni menos', () => {
    expect(isScrap(0.5, 400, meat)).toBe(false)
    expect(isScrap(0, 400, meat)).toBe(false)
  })

  it('una lata o un quesito enteros no son restos; a medias, sí', () => {
    expect(isScrap(60, 400, can)).toBe(false)
    expect(isScrap(15.6, 400, cheese)).toBe(false)
    expect(isScrap(30, 400, can)).toBe(true)
  })

  it('lo que va «por envases» no se pregunta', () => {
    expect(isScrap(20, 400, { ...meat, stockMode: 'by_pack' })).toBe(false)
  })
})

describe('scrapGroups', () => {
  const scrap = (itemId: string, extra: Partial<StockScrap> = {}): StockScrap => ({
    itemId,
    foodId: meat.id,
    location: 'fridge',
    quantity: 10,
    taken: 400,
    since: '2026-11-02T10:00:00Z',
    ...extra,
  })

  it('agrupa por alimento y sitio, con la fecha más antigua y los dos envases', () => {
    const groups = scrapGroups(
      [scrap('a'), scrap('b', { quantity: 15, since: '2026-11-01T10:00:00Z' }), scrap('c', { location: 'freezer' })],
      foods,
      new Map(),
    )
    expect(groups.map((group) => [group.location, group.grams, group.itemIds, group.since])).toEqual([
      ['fridge', 25, ['a', 'b'], '2026-11-01T10:00:00Z'],
      ['freezer', 10, ['c'], '2026-11-02T10:00:00Z'],
    ])
  })

  it('lo que aún gastarán las comidas de hoy tiene dueño', () => {
    expect(scrapGroups([scrap('a')], foods, new Map([[meat.id, 10]]))).toEqual([])
    expect(scrapGroups([scrap('a')], foods, new Map([[meat.id, 5]]))).toHaveLength(1)
  })

  it('fuera las unidades enteras y los alimentos que no se conocen', () => {
    expect(scrapGroups([scrap('a', { foodId: can.id, quantity: 60 }), scrap('b', { foodId: 'otro' })], foods, new Map())).toEqual([])
  })
})

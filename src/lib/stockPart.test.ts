import { describe, expect, it } from 'vitest'
import { FOODS } from '@/test/dayFixtures'
import type { StockItem } from './stock'
import { partGrams, partSetup } from './stockPart'

const item = (quantity: number, dishId: string | null = null): StockItem => ({ id: 's', foodId: 'f', dishId, location: 'pantry', openedOn: null, listWeek: null, createdAt: '2026-01-01', quantity })
describe('partSetup', () => {
  it('leche', () => {
    const food = { ...FOODS.pollo, mercadonaProduct: { id: 'p', name: 'Leche', packaging: 'Brik', thumbnailUrl: null, sizeFormat: 'l' as const, unitSize: 1, totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null } }
    const setup = partSetup(item(7000), food)!
    expect(setup).toMatchObject({ pack: { grams: 1000, name: 'Brik' }, initial: 1, max: 7 })
    expect([partGrams(1, setup, item(7000)), partGrams(7, setup, item(7000))]).toEqual([1000, 7000])
  })
  it('un paquete pasa a gramos', () => expect(partSetup(item(360), { ...FOODS.pollo, purchaseUnitId: 'u', units: [{ id: 'u', name: 'Paquete', grams: 360 }] })).toMatchObject({ pack: null, initial: 180, max: 360 }))
  it('sin paquete', () => expect(partSetup(item(1400), FOODS.pollo)).toMatchObject({ pack: null, initial: 700, max: 1400 }))
  it('plato', () => expect(partSetup(item(2, 'dish'), FOODS.pollo)).toBeNull())
})

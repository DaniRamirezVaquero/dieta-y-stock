import { describe, expect, it } from 'vitest'
import { FOODS } from '@/test/dayFixtures'
import { foodOpenGrams, foodPack } from './foodPack'
import type { Food } from './foods'

const product = { id: 'p', name: 'Leche', packaging: 'Brik', thumbnailUrl: null, sizeFormat: 'l' as const, unitSize: 1, totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null }

describe('foodPack', () => {
  it('unidad propia', () => expect(foodPack({ ...FOODS.pollo, purchaseUnitId: 'u', units: [{ id: 'u', name: 'Paquete', grams: 360 }] })).toEqual({ grams: 360, name: 'Paquete' }))
  it('producto', () => expect(foodPack({ ...FOODS.pollo, mercadonaProduct: product })).toEqual({ grams: 1000, name: 'Brik' }))
  it('paso de compra', () => expect(foodPack({ ...FOODS.pollo, purchaseStepG: 100, mercadonaProduct: product })).toBeNull())
  it('producto ud', () => expect(foodPack({ ...FOODS.pollo, mercadonaProduct: { ...product, sizeFormat: 'ud' } })).toBeNull())
  it('sin alimento', () => expect(foodPack(undefined)).toBeNull())
})

describe('foodOpenGrams', () => {
  const base = {
    purchaseStepG: null,
    purchaseUnitId: 'u-pack',
    units: [
      { id: 'u-pack', name: 'pack', grams: 1080 },
      { id: 'u-lata', name: 'lata', grams: 180 },
    ],
    mercadonaProduct: null,
  } as unknown as Food

  it('con unidad suelta abre esa unidad', () => {
    expect(foodOpenGrams({ ...base, openUnitId: 'u-lata' })).toBe(180)
  })

  it('sin unidad suelta abre el envase de compra', () => {
    expect(foodOpenGrams(base)).toBe(1080)
    expect(foodOpenGrams(undefined)).toBeUndefined()
  })
})

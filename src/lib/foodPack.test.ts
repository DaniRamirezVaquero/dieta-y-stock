import { describe, expect, it } from 'vitest'
import { FOODS } from '@/test/dayFixtures'
import { foodOpenGrams, foodPack, isLooseFood } from './foodPack'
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

describe('isLooseFood', () => {
  const loose = (over: Partial<Food>) =>
    isLooseFood({ openDays: null, openUnitId: null, purchaseStepG: null, purchaseUnitId: null, units: [], ...over } as Food)
  const unit = (name: string) => ({ purchaseUnitId: 'u', units: [{ id: 'u', name, grams: 200 }] })

  it('lo que va al peso o por piezas es suelto', () => {
    expect(loose({ purchaseStepG: 500 })).toBe(true)
    expect(loose(unit('Ud'))).toBe(true)
    expect(loose(unit('Pieza'))).toBe(true)
  })

  it('lo que lleva envase, o no dice cómo se compra, no', () => {
    expect(loose(unit('Malla'))).toBe(false)
    expect(loose(unit('Paquete'))).toBe(false)
    expect(loose({})).toBe(false)
  })

  it('la marca manda sobre el formato', () => {
    expect(loose({ ...unit('Malla'), opens: false })).toBe(true)
    expect(loose({ opens: false })).toBe(true)
    expect(loose({ ...unit('Ud'), opens: true })).toBe(false)
    expect(loose({ purchaseStepG: 500, opens: null })).toBe(true)
  })

  it('si caduca al empezarlo se sigue contando como abierto', () => {
    expect(loose({ purchaseStepG: 100, openDays: 2 })).toBe(false)
  })
})

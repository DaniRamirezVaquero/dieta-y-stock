import { describe, expect, it } from 'vitest'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { asksIfThawed, frozenFromUseful, thawYieldOf, yieldOfParts } from '@/lib/thawYield'

const product = (patch: Partial<MercadonaProduct>): MercadonaProduct => ({
  id: '1', name: 'Brócoli Hacendado ultracongelado', packaging: null, thumbnailUrl: null, sizeFormat: 'kg', unitSize: 1,
  totalUnits: null, unitName: null, packSize: null, drainedWeight: 0.9, approx: false, isPack: false, ean: null, categoryId: null,
  ...patch,
})

describe('thawYieldOf', () => {
  it('manda lo que rellena la casa', () => {
    expect(thawYieldOf({ thawYield: 0.72, mercadonaProduct: product({}) })).toBe(0.72)
  })

  it('deriva el rendimiento de un producto congelado con peso total y escurrido', () => {
    expect(thawYieldOf({ mercadonaProduct: product({}) })).toBeCloseTo(0.9)
  })

  it('ignora un tarro: escurrido es el líquido, no el hielo', () => {
    expect(thawYieldOf({ mercadonaProduct: product({ name: 'Alubia cocida Hacendado' }) })).toBeNull()
  })

  it('sin peso total (gambas, calamares) no se puede derivar', () => {
    expect(thawYieldOf({ mercadonaProduct: product({ unitSize: null, drainedWeight: 0.36 }) })).toBeNull()
  })

  it('un escurrido igual o mayor que el total no vale', () => {
    expect(thawYieldOf({ mercadonaProduct: product({ drainedWeight: 1 }) })).toBeNull()
  })

  it('sin alimento o sin producto, null', () => {
    expect(thawYieldOf(undefined)).toBeNull()
    expect(thawYieldOf({ mercadonaProduct: null })).toBeNull()
  })
})

describe('conversión', () => {
  it('360 g útiles con rendimiento 0,72 son 500 g congelados', () => {
    expect(frozenFromUseful(360, 0.72)).toBe(500)
  })

  it('redondea el congelado al gramo', () => {
    expect(frozenFromUseful(450, 0.83)).toBe(542)
  })
})

describe('recongelado (mejora 88)', () => {
  const food = { thawYield: 0.8, mercadonaProduct: null }
  it('pregunta solo de nevera a congelador, con rendimiento y sin marca previa', () => {
    expect(asksIfThawed({ location: 'fridge' }, food, 'freezer')).toBe(true)
    expect(asksIfThawed({ location: 'fridge', refrozen: true }, food, 'freezer')).toBe(false)
    expect(asksIfThawed({ location: 'pantry' }, food, 'freezer')).toBe(false)
    expect(asksIfThawed({ location: 'fridge' }, food, 'pantry')).toBe(false)
    expect(asksIfThawed({ location: 'fridge' }, { thawYield: null, mercadonaProduct: null }, 'freezer')).toBe(false)
  })
  it('lo recongelado rinde el 100 % y lo demás, lo del alimento', () => {
    expect(yieldOfParts([{ grams: 100, refrozen: true }], 0.8)).toBe(1)
    expect(yieldOfParts([{ grams: 100 }], 0.8)).toBe(0.8)
    expect(yieldOfParts([{ grams: 100, refrozen: true }, { grams: 200 }], 0.8)).toBeCloseTo(300 / 350)
  })
})

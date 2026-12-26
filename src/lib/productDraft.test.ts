import { describe, expect, it } from 'vitest'
import { emptyFoodDraft, quickFoodDraft } from '@/lib/foods'
import { makeProduct } from '@/test/productFixtures'
import { byWeightChange, isByWeight, productChange } from './productDraft'

const HUMMUS = makeProduct('p1', 'Hummus de garbanzos')

describe('productChange', () => {
  it('rellena nombre, tienda, vínculo y formato de compra', () => {
    const { change, notice } = productChange(emptyFoodDraft(), HUMMUS)

    expect(change).toMatchObject({ name: 'Hummus de garbanzos', store: 'mercadona', mercadonaTouched: true, mercadonaProduct: HUMMUS })
    expect(change.purchaseUnit).toBe('Tarrina')
    expect(change.units).toEqual([expect.objectContaining({ name: 'Tarrina', grams: '240' })])
    expect(notice).toBe('Se compra por: Tarrina (240 g)')
  })

  it('no pisa el nombre ni la unidad de compra ya puestos, salvo que se pida el nombre del producto', () => {
    const draft = { ...emptyFoodDraft(), name: 'Hummus', purchaseUnit: 'bote' }

    expect(productChange(draft, HUMMUS).change).not.toHaveProperty('name')
    expect(productChange(draft, HUMMUS).change).not.toHaveProperty('units')
    expect(productChange(draft, HUMMUS, { useProductName: true }).change.name).toBe('Hummus de garbanzos')
  })

  it('sin peso no pone formato de compra', () => {
    const { change, notice } = productChange(emptyFoodDraft(), makeProduct('p2', 'Huevos', { sizeFormat: 'ud' }))

    expect(change).not.toHaveProperty('purchaseUnit')
    expect(notice).toBeNull()
  })

  it('quickFoodDraft con producto arranca con su nombre y su formato', () => {
    const draft = quickFoodDraft({ name: 'humm', mercadonaProduct: HUMMUS })

    expect(draft).toMatchObject({ name: 'Hummus de garbanzos', store: 'mercadona', purchaseUnit: 'Tarrina' })
  })
})

describe('al peso (fase 34 B)', () => {
  it('isByWeight: con múltiplo de compra y sin unidad', () => {
    expect(isByWeight({ purchaseUnit: '', purchaseStepG: '100' })).toBe(true)
    expect(isByWeight({ purchaseUnit: '', purchaseStepG: ' ' })).toBe(false)
    expect(isByWeight({ purchaseUnit: 'Bandeja', purchaseStepG: '' })).toBe(false)
  })

  it('byWeightChange: el paso de la tienda, o el que ya tenía', () => {
    expect(byWeightChange({ store: 'butcher', purchaseStepG: '' })).toEqual({ purchaseUnit: '', purchaseStepG: '100' })
    expect(byWeightChange({ store: 'mercadona', purchaseStepG: '' })).toEqual({ purchaseUnit: '', purchaseStepG: '10' })
    expect(byWeightChange({ store: 'butcher', purchaseStepG: '250' })).toEqual({ purchaseUnit: '', purchaseStepG: '250' })
  })
})

describe('unidad suelta de un multipack', () => {
  const salmon = makeProduct('p9', 'Salmón ahumado', { packaging: 'Pack-2', unitSize: 0.3, totalUnits: 2, unitName: 'paquetes', isPack: true })

  it('un Pack-2 propone el paquete de dentro', () => {
    const { change, notice } = productChange(emptyFoodDraft(), salmon)

    expect(change).toMatchObject({ purchaseUnit: 'Pack-2', openUnit: 'Paquete' })
    expect(change.units).toEqual([
      expect.objectContaining({ name: 'Pack-2', grams: '300' }),
      expect.objectContaining({ name: 'Paquete', grams: '150' }),
    ])
    expect(notice).toBe('Se compra por: Pack-2 (300 g), con 2 sueltas dentro: Paquete (150 g)')
  })

  it('también al vincularlo a un alimento que ya se compraba por ese pack', () => {
    const draft = { ...emptyFoodDraft(), purchaseUnit: 'Pack-2', units: [{ key: 'u', name: 'Pack-2', grams: '300' }] }

    expect(productChange(draft, salmon).change).toMatchObject({ openUnit: 'Paquete' })
  })

  it('no pisa la unidad suelta elegida', () => {
    const draft = { ...emptyFoodDraft(), openUnit: 'Lata' }

    expect(productChange(draft, salmon).change).not.toHaveProperty('openUnit')
  })

  it('lo que va dentro de un mismo envase (lonchas) no cuenta', () => {
    const lonchas = makeProduct('p10', 'Jamón', { packaging: 'Paquete', totalUnits: 10, unitName: 'lonchas', isPack: true })

    expect(productChange(emptyFoodDraft(), lonchas).change).not.toHaveProperty('openUnit')
  })
})

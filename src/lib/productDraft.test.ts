import { describe, expect, it } from 'vitest'
import { emptyFoodDraft, quickFoodDraft } from '@/lib/foods'
import { makeProduct } from '@/test/productFixtures'
import { productChange } from './productDraft'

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

import { describe, expect, it } from 'vitest'
import type { Food } from '@/lib/foods'
import { makeProduct } from '@/test/productFixtures'
import { convertText, foodAmountUnits, GRAMS_UNIT } from './amountUnits'

const food = (units: Food['units']): Food => ({
  id: 'f', name: 'Leche', category: 'other', kcal: 0, protein: 0, carbs: 0, fat: 0, store: 'mercadona', location: 'fridge', isStaple: false,
  keeping: 'keeps', stockMode: 'weighed', openDays: null, thawNeeded: false, openedLocation: null, household: false, maxServingG: null, mainKind: null,
  portionStepG: null, portionUnitId: 'glass', purchaseStepG: null, purchaseUnitId: 'cup', units, mercadonaProduct: null,
})

describe('foodAmountUnits', () => {
  it('pone primero la unidad preferida, evita nombres repetidos y deja g al final', () => {
    expect(foodAmountUnits(food([{ id: 'cup', name: 'Vaso', grams: 200 }, { id: 'glass', name: 'vaso', grams: 200 }, { id: 'piece', name: 'Unidad', grams: 50 }])).map((u) => u.key)).toEqual(['glass', 'piece', 'g'])
    expect(foodAmountUnits(food([{ id: 'cup', name: 'Vaso', grams: 200 }, { id: 'glass', name: 'vaso', grams: 200 }]), 'purchase')[0].key).toBe('cup')
  })

  it('ofrece el envase del producto aunque la propuesta sea la ración', () => {
    const milk = { ...food([{ id: 'vaso', name: 'Vaso', grams: 200 }]), portionUnitId: 'vaso', purchaseUnitId: null, mercadonaProduct: makeProduct('p', 'Leche entera', { sizeFormat: 'l', unitSize: 1, packaging: 'Brik' }) }
    expect(foodAmountUnits(milk).map((unit) => unit.label)).toEqual(['Vaso', 'Brik', 'g'])
  })

  it('sin unidades o sin alimento ofrece solo gramos', () => {
    expect(foodAmountUnits(undefined)).toEqual([GRAMS_UNIT])
    expect(foodAmountUnits(food([]))).toEqual([GRAMS_UNIT])
  })

  it('convierte fracciones y conserva el texto inválido', () => {
    const glass = { key: 'glass', label: 'Vaso', grams: 200 }
    expect(convertText('1½', glass, GRAMS_UNIT)).toBe('300')
    expect(convertText('abc', glass, GRAMS_UNIT)).toBe('abc')
  })
})

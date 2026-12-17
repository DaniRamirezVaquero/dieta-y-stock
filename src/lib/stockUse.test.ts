import { describe, expect, it } from 'vitest'
import { makeFood } from '@/test/dayFixtures'
import { amountText, stepAmount, useSetup, usedNotice } from './stockUse'

const huevo = makeFood('h', 'Huevo', 150, 13, 1, 10, {
  units: [{ id: 'u', name: 'huevo', grams: 60 }],
  portionUnitId: 'u',
})

describe('useSetup', () => {
  it('en unidades de ración con pasos de ¼ y 1 de inicio', () => {
    expect(useSetup(huevo)).toEqual({ unit: { id: 'u', name: 'huevo', grams: 60 }, step: 0.25, initial: 1 })
  })
  it('en gramos: 50 g, o el múltiplo de compra del alimento', () => {
    expect(useSetup(makeFood('p', 'Pechuga', 110, 23, 0, 2))).toMatchObject({ unit: null, step: 50, initial: 50 })
    expect(useSetup(makeFood('p', 'Pechuga', 110, 23, 0, 2, { purchaseStepG: 100 }))).toMatchObject({ step: 100 })
  })
})

describe('stepAmount', () => {
  it('avanza de ¼ en ¼ en unidades', () => {
    expect(stepAmount(1, 1, useSetup(huevo))).toBe(1.25)
    expect(stepAmount(0.25, -1, useSetup(huevo))).toBe(0.25)
  })
  it('avanza de paso en paso en gramos, sin bajar de uno', () => {
    const grams = useSetup(makeFood('p', 'Pechuga', 110, 23, 0, 2))
    expect(stepAmount(50, 1, grams)).toBe(100)
    expect(stepAmount(120, -1, grams)).toBe(100)
    expect(stepAmount(50, -1, grams)).toBe(50)
  })
})

describe('usedNotice', () => {
  const grams = useSetup(makeFood('p', 'Pechuga', 110, 23, 0, 2))
  it('cuenta lo usado', () => {
    expect(usedNotice('Pechuga', 200, 200, grams.unit)).toBe('Usados 200 g de pechuga.')
  })
  it('avisa si salió menos de lo pedido', () => {
    expect(usedNotice('Pechuga', 120, 200, grams.unit)).toBe('Solo quedaban 120 g: apuntado lo que había.')
  })
  it('avisa si no quedaba nada', () => {
    expect(usedNotice('Pechuga', 0, 200, grams.unit)).toBe('No quedaba nada de pechuga en el stock.')
  })
  it('habla en fracciones con unidad de ración', () => {
    expect(usedNotice('Aguacate', 15, 15, { name: 'aguacate', grams: 60 })).toBe('Aguacate: usado ¼ aguacate.')
  })
})

describe('amountText', () => {
  it('pasa a gramos si la fracción no llega a ¼', () => {
    expect(amountText(1, { name: 'huevo', grams: 60 })).toBe('1 g')
  })
})

import { describe, expect, it } from 'vitest'
import type { Food } from '@/lib/foods'
import { amountText, fieldUnit, gramsFromText, personGrams, lineAmount } from './mealUnits'

function food(name: string, units: Food['units'], portionUnitId: string | null, purchaseUnitId: string | null = null): Food {
  return {
    id: name,
    name,
    category: 'other',
    kcal: 100,
    protein: 1,
    carbs: 1,
    fat: 1,
    store: 'mercadona',
    location: 'pantry',
    isStaple: false,
    keeping: 'freezes',
    stockMode: 'weighed',
    openDays: null,
    thawNeeded: true,
    openedLocation: null,
    household: false,
    maxServingG: null,
    mainKind: null,
    portionStepG: null,
    portionUnitId,
    purchaseStepG: null,
    purchaseUnitId,
    units,
    mercadonaProduct: null,
  }
}

describe('unidades de los campos de comida', () => {
  const aguacate = food('Aguacate', [{ id: 'u', name: 'aguacate', grams: 200 }], 'u')
  const unit = { name: 'aguacate', grams: 200 }

  it('admite cuartos de unidad de ración', () => {
    expect(fieldUnit(aguacate, 50)).toEqual(unit)
    expect(amountText(50, unit)).toBe('¼')
  })

  it('formatea y convierte unidades enteras', () => {
    const yogur = food('Yogur', [{ id: 'r', name: 'yogur', grams: 125 }], 'r')
    const yogurtUnit = { name: 'yogur', grams: 125 }
    expect(fieldUnit(yogur, 250)).toEqual(yogurtUnit)
    expect(amountText(250, yogurtUnit)).toBe('2')
    expect(gramsFromText('2', yogurtUnit)).toBe(250)
  })

  it('no usa fracciones de la unidad de compra', () => {
    const arroz = food('Arroz', [{ id: 'p', name: 'paquete', grams: 1000 }], null, 'p')
    expect(fieldUnit(arroz, 250)).toBeNull()
    expect(amountText(250, null)).toBe('250')
  })

  it('no ofrece una unidad de ración que no sea múltiplo de cuarto', () => {
    const tomate = food('Tomate', [{ id: 'r', name: 'tomate', grams: 150 }], 'r')
    expect(fieldUnit(tomate, 100)).toBeNull()
  })

  it.each(['1/2', '½', '0,5'])('parsea %s como media unidad', (text) => {
    expect(gramsFromText(text, unit)).toBe(100)
  })

  it.each(['-1', 'abc', '1/0'])('rechaza %s', (text) => {
    expect(gramsFromText(text, unit)).toBeNull()
  })

  it('rechaza cantidades que superan el máximo', () => {
    expect(gramsFromText('1000000', null)).toBeNull()
  })

  it('lo de una persona llega a 5.000 g y admite coma decimal', () => {
    expect(personGrams('200,5', null)).toBe(200.5)
    expect(personGrams('5000', null)).toBe(5000)
    expect(personGrams('9999', null)).toBeNull()
  })

  it('lo propuesto en gramos y escrito en unidades da los mismos gramos', () => {
    // 51 g no son «¼» de 200 g: se queda en gramos y no inventa una cifra distinta de la propuesta.
    expect(fieldUnit(aguacate, 51)).toBeNull()
    expect(fieldUnit(aguacate, 50.02)).toEqual(unit)
  })

  it('lineAmount lee raciones enteras o gramos en la unidad de la línea', () => {
    expect(lineAmount({ unit: 'servings' }, '2')).toBe(2)
    expect(lineAmount({ unit: 'g', fieldUnit: unit }, '½')).toBe(100)
    expect(lineAmount({ unit: 'g', fieldUnit: null }, '80,5')).toBe(80.5)
    expect(lineAmount({ unit: 'g' }, 'abc')).toBeNull()
  })
})

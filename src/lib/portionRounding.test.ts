import { describe, expect, it } from 'vitest'
import { DEFAULT_STEP_G, roundPortion } from './portionRounding'

const open = { unitGrams: null, min: 0, max: Infinity }

describe('roundPortion', () => {
  it('redondea al paso del alimento', () => {
    expect(roundPortion(557, { ...open, stepG: 25 })).toEqual({ grams: 550, units: null })
  })

  it('afina a 5 g cuando el paso se aleja más del 10 %', () => {
    expect(roundPortion(36, { ...open, stepG: 25 })).toEqual({ grams: 35, units: null })
    expect(roundPortion(62, { ...open, stepG: 25 })).toEqual({ grams: 60, units: null })
  })

  it('con unidad entera redondea a unidades', () => {
    expect(roundPortion(170, { stepG: 10, unitGrams: 60, min: 0, max: Infinity })).toEqual({ grams: 180, units: 3 })
  })

  it('con unidad entera nunca baja de una unidad', () => {
    expect(roundPortion(5, { stepG: 10, unitGrams: 60, min: 0, max: Infinity })).toEqual({ grams: 60, units: 1 })
  })

  it('con unidad entera respeta el rango cuando cabe alguna unidad', () => {
    expect(roundPortion(300, { stepG: 10, unitGrams: 60, min: 0, max: 130 })).toEqual({ grams: 120, units: 2 })
    expect(roundPortion(20, { stepG: 10, unitGrams: 60, min: 100, max: 400 })).toEqual({ grams: 120, units: 2 })
  })

  it('con unidad entera y un rango sin unidades posibles se queda con el redondeo simple', () => {
    expect(roundPortion(100, { stepG: 10, unitGrams: 60, min: 70, max: 100 })).toEqual({ grams: 120, units: 2 })
  })

  it('no pasa del máximo ni baja del mínimo', () => {
    expect(roundPortion(93, { stepG: 10, unitGrams: null, min: 60, max: 90 }).grams).toBe(90)
    expect(roundPortion(50, { stepG: 10, unitGrams: null, min: 60, max: 90 }).grams).toBe(60)
  })

  it('si el rango no contiene ningún múltiplo del paso usa el borde del rango', () => {
    expect(roundPortion(100, { stepG: 25, unitGrams: null, min: 52, max: 58 }).grams).toBe(58)
    expect(roundPortion(100, { stepG: 25, unitGrams: null, min: 51, max: 59 }).grams).toBe(59)
    expect(roundPortion(20, { stepG: 25, unitGrams: null, min: 52, max: 58 }).grams).toBe(55)
  })

  it('0 se queda en 0 y lo pequeño nunca es 0', () => {
    expect(roundPortion(0, { ...open, stepG: 10 })).toEqual({ grams: 0, units: null })
    expect(roundPortion(0, { stepG: 10, unitGrams: 60, min: 0, max: Infinity })).toEqual({ grams: 0, units: 0 })
    expect(roundPortion(4, { ...open, stepG: 10 }).grams).toBe(5)
  })

  it('el paso por defecto depende del tipo', () => {
    expect(DEFAULT_STEP_G).toEqual({ protein: 25, carb: 10, other: 10 })
  })
})

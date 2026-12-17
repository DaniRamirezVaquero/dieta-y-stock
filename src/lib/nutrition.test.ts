import { describe, expect, it } from 'vitest'
import {
  ZERO_MACROS,
  addMacros,
  formatNumber,
  gramsOf,
  kcalFromMacros,
  kcalMismatch,
  macrosOfGrams,
  parseDecimal,
  scaleMacros,
  subtractMacros,
} from './nutrition'

describe('parseDecimal', () => {
  it.each([
    ['12,5', 12.5],
    [' 7 ', 7],
    ['.5', 0.5],
    ['', null],
    ['1.2.3', null],
    ['abc', null],
  ])('%j → %j', (text, expected) => {
    expect(parseDecimal(text)).toBe(expected)
  })
})

describe('formatNumber', () => {
  it('usa coma decimal y no añade ceros', () => {
    expect(formatNumber(23.1)).toBe('23,1')
    expect(formatNumber(0)).toBe('0')
    expect(formatNumber(110)).toBe('110')
    expect(formatNumber(1234.56, 2)).toBe('1234,56')
  })
})

describe('kcalFromMacros', () => {
  it('suma 4P + 4H + 9G redondeado', () => {
    expect(kcalFromMacros({ protein: 23.1, carbs: 0, fat: 1.9 })).toBe(110)
  })
})

describe('kcalMismatch', () => {
  it('acepta el pollo', () => {
    expect(kcalMismatch({ kcal: 110, protein: 23.1, carbs: 0, fat: 1.9 })).toBe(false)
  })
  it('avisa si las kcal no cuadran', () => {
    expect(kcalMismatch({ kcal: 500, protein: 10, carbs: 10, fat: 10 })).toBe(true)
  })
  it('no avisa por debajo del mínimo (café)', () => {
    expect(kcalMismatch({ kcal: 2, protein: 0.1, carbs: 0.3, fat: 0 })).toBe(false)
  })
})

describe('gramsOf', () => {
  it('multiplica por la unidad o devuelve los gramos', () => {
    expect(gramsOf(2, 30)).toBe(60)
    expect(gramsOf(150, null)).toBe(150)
  })
})

describe('operaciones con macros', () => {
  const a = { kcal: 100, protein: 10, carbs: 20, fat: 2 }
  const b = { kcal: 30, protein: 15, carbs: 5, fat: 1 }

  it('suma sin mutar', () => {
    expect(addMacros(a, b)).toEqual({ kcal: 130, protein: 25, carbs: 25, fat: 3 })
    expect(addMacros(ZERO_MACROS, a)).toEqual(a)
    expect(a.kcal).toBe(100)
  })
  it('resta con mínimo 0', () => {
    expect(subtractMacros(a, b)).toEqual({ kcal: 70, protein: 0, carbs: 15, fat: 1 })
  })
  it('escala y calcula los macros de unos gramos', () => {
    expect(scaleMacros(a, 2)).toEqual({ kcal: 200, protein: 20, carbs: 40, fat: 4 })
    expect(macrosOfGrams(a, 50)).toEqual({ kcal: 50, protein: 5, carbs: 10, fat: 1 })
  })
})

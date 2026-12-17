import { describe, expect, it } from 'vitest'
import { draftMacros, suggestCategory, suggestKeeping, suggestLocation } from './foodDefaults'

const macros = (kcal: number, protein: number, carbs: number, fat: number) => ({ kcal, protein, carbs, fat })

describe('draftMacros', () => {
  it('lee los cuatro macros con coma decimal', () => {
    expect(draftMacros({ kcal: '120', protein: '22,5', carbs: '0', fat: '3' })).toEqual(macros(120, 22.5, 0, 3))
  })

  it('es null si falta alguno, no es número o son todos cero', () => {
    expect(draftMacros({ kcal: '120', protein: '', carbs: '0', fat: '3' })).toBeNull()
    expect(draftMacros({ kcal: 'x', protein: '1', carbs: '0', fat: '3' })).toBeNull()
    expect(draftMacros({ kcal: '0', protein: '0', carbs: '0', fat: '0' })).toBeNull()
  })
})

describe('suggestCategory', () => {
  it('proteína: ≥ 15 g y ≥ 40 % de las kcal', () => {
    expect(suggestCategory(macros(110, 23, 0, 1.5))).toBe('protein')
    expect(suggestCategory(macros(400, 15, 50, 10))).toBe('carb')
  })

  it('proteína de poca densidad no cuenta', () => {
    // 15 g de proteína = 60 kcal de 400: 15 %.
    expect(suggestCategory(macros(400, 15, 20, 25))).toBeNull()
    // 12 g de proteína, 100 % de las kcal pero < 15 g.
    expect(suggestCategory(macros(48, 12, 0, 0))).toBeNull()
  })

  it('hidrato: ≥ 40 g o ≥ 50 % de las kcal', () => {
    expect(suggestCategory(macros(360, 8, 75, 1.5))).toBe('carb')
    // 25 g de hidratos = 100 kcal de 180: 56 %.
    expect(suggestCategory(macros(180, 3, 25, 8))).toBe('carb')
  })

  it('sin conclusión clara no propone nada', () => {
    expect(suggestCategory(macros(884, 0, 0, 100))).toBeNull()
    expect(suggestCategory(macros(160, 2, 9, 15))).toBeNull()
  })

  it('sin kcal usa las que salen de los macros', () => {
    expect(suggestCategory(macros(0, 25, 0, 5))).toBe('protein')
  })
})

describe('suggestLocation', () => {
  it('nevera para proteínas y para carnicería o frutería', () => {
    expect(suggestLocation('protein', 'mercadona')).toBe('fridge')
    expect(suggestLocation('other', 'butcher')).toBe('fridge')
    expect(suggestLocation('carb', 'greengrocer')).toBe('fridge')
  })

  it('el resto no propone ubicación', () => {
    expect(suggestLocation('carb', 'mercadona')).toBeNull()
    expect(suggestLocation('other', 'other')).toBeNull()
  })
})

describe('suggestKeeping', () => {
  it('la frutería se compra en su semana y la carnicería se congela', () => {
    expect(suggestKeeping('greengrocer')).toBe('weekly')
    expect(suggestKeeping('butcher')).toBe('freezes')
  })

  it('Mercadona y otra tienda no proponen nada', () => {
    expect(suggestKeeping('mercadona')).toBeNull()
    expect(suggestKeeping('other')).toBeNull()
  })
})

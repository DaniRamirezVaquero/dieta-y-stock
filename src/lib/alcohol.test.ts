import { describe, expect, it } from 'vitest'
import { actualMealMacros } from '@/lib/mealIntake'
import { asInDish, kcalMismatch, macrosOfGrams, ZERO_MACROS } from '@/lib/nutrition'
import { isAlcoholName } from '@/lib/stockDefaults'

const wine = { kcal: 82, protein: 0.1, carbs: 2.6, fat: 0, hasAlcohol: true }
const sweet = { kcal: 225, protein: 0.2, carbs: 35, fat: 0, hasAlcohol: true }

describe('isAlcoholName', () => {
  // Los mismos casos que supabase/tests/food_alcohol.test.sql.
  it('reconoce por la primera palabra, sin mayúsculas ni tildes', () => {
    for (const name of ['Vino blanco', 'Vino de Jerez', 'CHAMPÁN brut', 'Coñac', 'Licor casero']) expect(isAlcoholName(name)).toBe(true)
    for (const name of ['Vinagre de vino', 'Cerveza sin alcohol', 'Cerveza 0,0', 'Levadura de cerveza', 'Ronco']) expect(isAlcoholName(name)).toBe(false)
  })
})

describe('asInDish', () => {
  it('dentro de un plato solo cuenta los macros', () => {
    expect(macrosOfGrams(asInDish(wine), 100).kcal).toBe(11)
    expect(macrosOfGrams(asInDish(sweet), 30).kcal).toBeCloseTo(42.3)
    expect(asInDish(asInDish(wine)).kcal).toBe(11)
  })
  it('suelto y en un plato a la vez pondera por los gramos', () => {
    expect(asInDish(wine, 0.5).kcal).toBe(46.5)
    expect(asInDish(wine, 0)).toBe(wine)
  })
  it('sin la marca no cambia nada y nunca sube las kcal', () => {
    const plain = { ...wine, hasAlcohol: false }
    expect(asInDish(plain)).toBe(plain)
    expect(asInDish({ ...wine, kcal: 5 }).kcal).toBe(5)
  })
  it('con la marca solo avisa si faltan kcal', () => {
    expect(kcalMismatch(wine, true)).toBe(false)
    expect(kcalMismatch({ ...sweet, kcal: 60 }, true)).toBe(true)
  })
})

describe('al confirmar', () => {
  it('quitar el vino de una receta resta lo que se había sumado; suelto, todas sus kcal', () => {
    const portion = { meal: 'lunch' as const, mains: [], macros: { ...ZERO_MACROS, kcal: 500 } }
    const catalog = { foods: new Map([['w', wine as never]]), dishes: new Map() }
    const left = (dishShare: number) =>
      actualMealMacros(portion, new Map(), catalog, [{ foodId: 'w', planned: 100, eaten: 0, dishShare }])!.kcal
    expect(left(1)).toBe(489)
    expect(left(0)).toBe(418)
  })
})

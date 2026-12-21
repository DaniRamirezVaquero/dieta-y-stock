import { describe, expect, it } from 'vitest'
import { proteinMealDots } from './proteinMeals'

describe('proteinMealDots (mejora 100: contador con umbral por comida)', () => {
  it('umbral por tipo de comida: ligeras 0,25 g/kg, principales 0,4 g/kg', () => {
    // 80 kg → desayuno/merienda 20 g, almuerzo/cena 32 g.
    expect(proteinMealDots({ breakfast: 20, lunch: 31.9, snack: 19.9, dinner: 32 }, 80)).toEqual([1, 0.5, 0.5, 1])
  })

  it('media pelotita al llegar a la mitad del umbral, y no antes', () => {
    // 80 kg → mitad: desayuno 10 g, almuerzo 16 g.
    expect(proteinMealDots({ breakfast: 10, lunch: 15.9, snack: 9.9, dinner: 16 }, 80)).toEqual([0.5, 0, 0, 0.5])
  })

  it('la media mañana no entra en los 4 puntos', () => {
    expect(proteinMealDots({ breakfast: 0, mid_morning: 100, lunch: 0, snack: 0, dinner: 0 }, 75)).toEqual([0, 0, 0, 0])
  })

  it('saltada (0) y sin dato (null/ausente) no suman; estimada cuenta con lo registrado', () => {
    expect(proteinMealDots({ breakfast: 0, lunch: null, dinner: 40 }, 75)).toEqual([0, 0, 0, 1])
  })

  it('sin peso no hay puntos', () => {
    expect(proteinMealDots({ lunch: 100 }, null)).toBeNull()
    expect(proteinMealDots({ lunch: 100 }, undefined)).toBeNull()
    expect(proteinMealDots({ lunch: 100 }, 0)).toBeNull()
  })

  it('un día típico bien repartido llena los cuatro puntos', () => {
    // 77 kg → ligeras 19,25 g, principales 30,8 g.
    expect(proteinMealDots({ breakfast: 20, lunch: 55, snack: 20, dinner: 55 }, 77)).toEqual([1, 1, 1, 1])
  })
})

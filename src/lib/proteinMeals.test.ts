import { describe, expect, it } from 'vitest'
import { proteinMealDots } from './proteinMeals'

describe('proteinMealDots (mejora 100: contador en el resumen)', () => {
  it('umbral exacto 0,4 g/kg: llegar justo suma, quedarse corto no', () => {
    // 75 kg → 30 g por comida.
    expect(proteinMealDots({ breakfast: 30, lunch: 29.9, snack: 45, dinner: 0 }, 75)).toEqual([true, false, true, false])
  })

  it('la media mañana no entra en los 4 puntos', () => {
    expect(proteinMealDots({ breakfast: 0, mid_morning: 100, lunch: 0, snack: 0, dinner: 0 }, 75)).toEqual([
      false,
      false,
      false,
      false,
    ])
  })

  it('saltada (0) y sin dato (null/ausente) no suman; estimada cuenta con lo registrado', () => {
    expect(proteinMealDots({ breakfast: 0, lunch: null, dinner: 40 }, 75)).toEqual([false, false, false, true])
  })

  it('sin peso no hay puntos', () => {
    expect(proteinMealDots({ lunch: 100 }, null)).toBeNull()
    expect(proteinMealDots({ lunch: 100 }, undefined)).toBeNull()
    expect(proteinMealDots({ lunch: 100 }, 0)).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { MEAL_ORDER, mealWithArticle, mealWithDe } from './dietLabels'

describe('mealWithArticle / mealWithDe', () => {
  it('concuerdan en género con cada comida', () => {
    expect(MEAL_ORDER.map(mealWithArticle)).toEqual(['el desayuno', 'la media mañana', 'el almuerzo', 'la merienda', 'la cena'])
    expect(MEAL_ORDER.map(mealWithDe)).toEqual(['del desayuno', 'de la media mañana', 'del almuerzo', 'de la merienda', 'de la cena'])
  })
})

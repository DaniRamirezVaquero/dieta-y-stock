import { describe, expect, it } from 'vitest'
import { dishRecipeLines, dishTotalServingText } from './dishRecipe'
import type { Dish, DishIngredient } from './dishes'

const ingredient = (over: Partial<DishIngredient>): DishIngredient => ({
  id: over.foodName ?? 'i',
  foodId: over.foodName ?? 'f',
  foodName: 'Alimento',
  role: 'peripheral',
  amount: null,
  unitId: null,
  unitName: null,
  unitGrams: null,
  basis: null,
  countsKcal: true,
  share: 100,
  minAmount: null,
  maxAmount: null,
  prep: null,
  ...over,
})

const dish = (over: Partial<Dish>): Dish => ({
  id: 'd1',
  name: 'Plato',
  batchFriendly: false,
  proportion: null,
  fridgeDays: 3,
  steps: [],
  ingredients: [],
  ...over,
})

describe('dishRecipeLines', () => {
  it('periféricos con su cantidad por persona, unidad casera con gramos y tanda marcada', () => {
    const lines = dishRecipeLines(
      dish({
        ingredients: [
          ingredient({ foodName: 'Zanahoria', amount: 1, unitName: 'ud', unitGrams: 80, basis: 'serving' }),
          ingredient({ foodName: 'Patata', amount: 100, basis: 'serving' }),
          ingredient({ foodName: 'Cebolla', amount: 1, unitName: 'ud', unitGrams: 120, basis: 'batch' }),
          ingredient({ foodName: 'Sal', role: 'staple' }),
        ],
      }),
    )
    expect(lines.map((line) => [line.name, line.quantity.text, line.detail])).toEqual([
      ['Zanahoria', '1 ud', 'Periférico · por persona'],
      ['Patata', '100 g', 'Periférico · por persona'],
      ['Cebolla', '1 ud', 'Periférico · por tanda'],
      ['Sal', 'a gusto', 'Básico de despensa'],
    ])
  })

  it('un periférico en puñados enseña solo puñados, con los gramos ocultos; sin gramos definidos, sin equivalencia', () => {
    const lines = dishRecipeLines(
      dish({
        ingredients: [
          ingredient({ foodName: 'Queso rallado', amount: 1.5, unitName: 'puñado', unitGrams: 30, basis: 'serving' }),
          ingredient({ foodName: 'Frutos secos', amount: 2, unitName: 'puñado', unitGrams: null, basis: 'serving' }),
        ],
      }),
    )
    expect(lines.map((line) => line.quantity)).toEqual([
      { text: '1½ puñados', gramsText: '45 g' },
      { text: '2 puñados', gramsText: null },
    ])
  })

  it('la principal enseña su rango por ración, entero o de un solo lado', () => {
    const lines = dishRecipeLines(
      dish({
        ingredients: [
          ingredient({ foodName: 'Lentejas', role: 'main_carb', minAmount: 60, maxAmount: 90, share: 50 }),
          ingredient({ foodName: 'Pollo', role: 'main_protein', maxAmount: 250 }),
          ingredient({ foodName: 'Arroz', role: 'main_carb', minAmount: 40, share: 50 }),
        ],
      }),
    )
    expect(lines[0]).toMatchObject({ quantity: { text: '60–90 g', gramsText: null }, detail: 'Hidrato principal · 50 % · rango por ración' })
    expect(lines[1]).toMatchObject({ quantity: { text: 'hasta 250 g', gramsText: null }, detail: 'Proteína principal · rango por ración' })
    expect(lines[2]).toMatchObject({ quantity: { text: 'desde 40 g', gramsText: null } })
  })

  it('principal sin rango: ninguna cantidad inventada', () => {
    const [line] = dishRecipeLines(dish({ ingredients: [ingredient({ foodName: 'Pollo', role: 'main_protein' })] }))
    expect(line.quantity).toEqual({ text: '—', gramsText: null })
    expect(line.detail).toContain('sin cantidad fija')
  })

  it('proporción fija: la principal lleva los gramos de referencia de la receta', () => {
    const fixed = dish({
      proportion: { referenceG: 300, minTotalG: 350, maxTotalG: 450 },
      ingredients: [ingredient({ foodName: 'Calabacín', role: 'main_carb', minAmount: 100, maxAmount: 200 })],
    })
    expect(dishRecipeLines(fixed)[0]).toMatchObject({
      quantity: { text: '300 g', gramsText: null },
      detail: 'Hidrato principal · gramos de referencia de la receta',
    })
    expect(dishTotalServingText(fixed)).toBe('350–450 g por persona')
    expect(dishTotalServingText(dish({}))).toBeNull()
  })
})

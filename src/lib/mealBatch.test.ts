import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { DAY, dayData } from '@/test/dayData'
import { LENTEJAS_CON_POLLO } from '@/test/dayFixtures'
import { cookedBatch, rationLines } from './mealBatch'

const { catalog } = buildDayView(dayData(), DAY)
const cook = {
  batchId: 'b1',
  dishId: LENTEJAS_CON_POLLO.id,
  dishName: 'Lentejas',
  servings: 4,
  eaters: ['u1', 'u2'],
  eatenNow: 2,
  leftovers: 2,
  suggested: 'fridge' as const,
}
const ingredient = LENTEJAS_CON_POLLO.ingredients[0].foodId

describe('cookedBatch', () => {
  it('cocina todas las raciones si sale algún ingrediente de la olla', () => {
    expect(cookedBatch(cook, [{ foodId: ingredient, quantity: 100 }], catalog, 'freezer')).toEqual({
      dishId: cook.dishId,
      servings: 4,
      location: 'freezer',
    })
  })

  it('no cocina si todo lo de la olla está a 0 o no hay tanda', () => {
    expect(cookedBatch(cook, [{ foodId: ingredient, quantity: 0 }], catalog, 'fridge')).toBeNull()
    expect(cookedBatch(cook, [], catalog, 'fridge')).toBeNull()
    expect(cookedBatch(null, [{ foodId: ingredient, quantity: 100 }], catalog, 'fridge')).toBeNull()
  })

  it('lo propio de una persona no cuenta como cocinar la tanda', () => {
    expect(cookedBatch(cook, [{ foodId: ingredient, quantity: 100, userId: 'u1' }], catalog, 'fridge')).toBeNull()
  })

  it('una tanda con todo «a ojo» se guarda aunque no salga ninguna línea', () => {
    const ids = new Set(LENTEJAS_CON_POLLO.ingredients.map((item) => item.foodId))
    const foods = new Map(
      [...catalog.foods].map(([id, food]) => [id, ids.has(id) ? { ...food, stockMode: 'by_pack' as const } : food] as const),
    )
    expect(cookedBatch(cook, [], { ...catalog, foods }, 'fridge')).toMatchObject({ servings: 4 })
  })
})

describe('rationLines', () => {
  it('una ración por persona que come ahora, cada una suya', () => {
    expect(rationLines(cook)).toEqual([
      { dishId: cook.dishId, quantity: 1, userId: 'u1' },
      { dishId: cook.dishId, quantity: 1, userId: 'u2' },
    ])
  })
})

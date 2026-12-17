import { describe, expect, it } from 'vitest'
import type { DietOption } from '@/lib/diets'
import type { CookingBatch } from '@/lib/planResolve'
import { mealSwitch, type MealSwitchInput } from './mealSwitch'

const option = (id: string, dishIds: string[] = []) => ({
  id,
  name: id,
  description: null,
  selected: true,
  own: false,
  items: dishIds.map((dishId) => ({ id: dishId, dishId, foodId: null, name: dishId, amount: null, unitName: null, unitGrams: null })),
  itemGroups: [],
}) as DietOption
const batch = (date: string, meal: CookingBatch['meals'][number]['meal'], dishId = 'P'): CookingBatch => ({
  id: 'batch-1', dishId, cookOn: date, meals: [{ date, meal }],
})
const input = (overrides: Partial<MealSwitchInput> = {}): MealSwitchInput => ({
  date: '2026-12-08', meal: 'breakfast', picked: option('B'), houseOption: option('A'),
  defaultOption: option('A'), perPerson: false, userId: 'user-1', batches: [], ...overrides,
})

describe('mealSwitch', () => {
  it('guarda la opción elegida para la casa', () => {
    expect(mealSwitch(input())).toEqual({ kind: 'house', change: { date: '2026-12-08', meal: 'breakfast', optionId: 'B' }, dropped: [] })
  })

  it('vuelve al turno con null', () => {
    expect(mealSwitch(input({ picked: option('A') }))).toEqual({ kind: 'house', change: { date: '2026-12-08', meal: 'breakfast', optionId: null }, dropped: [] })
  })

  it('saca de la tanda la comida si la nueva opción no lleva su plato', () => {
    expect(mealSwitch(input({ batches: [batch('2026-12-08', 'breakfast')] }))).toMatchObject({ dropped: [{ date: '2026-12-08', meal: 'breakfast' }] })
  })

  it('mantiene la comida en la tanda si la nueva opción lleva su plato', () => {
    expect(mealSwitch(input({ picked: option('B', ['P']), batches: [batch('2026-12-08', 'breakfast')] }))).toMatchObject({ dropped: [] })
  })

  it.each([
    batch('2026-12-09', 'breakfast'),
    batch('2026-12-08', 'snack'),
  ])('no saca una comida de otra fecha o comida', (cookingBatch) => {
    expect(mealSwitch(input({ batches: [cookingBatch] }))).toMatchObject({ dropped: [] })
  })

  it('guarda una elección personal distinta de la casa', () => {
    expect(mealSwitch(input({ perPerson: true }))).toEqual({ kind: 'person', change: { date: '2026-12-08', meal: 'breakfast', userId: 'user-1', optionId: 'B' } })
  })

  it('borra la elección personal al elegir la opción de la casa', () => {
    expect(mealSwitch(input({ perPerson: true, picked: option('A') }))).toMatchObject({ kind: 'person', change: { optionId: null } })
  })

  it('guarda el turno personalmente si la casa eligió a mano otra opción', () => {
    expect(mealSwitch(input({ perPerson: true, houseOption: option('C'), picked: option('A') }))).toMatchObject({ kind: 'person', change: { optionId: 'A' } })
  })
})

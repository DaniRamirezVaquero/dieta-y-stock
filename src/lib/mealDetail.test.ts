import { describe, expect, it } from 'vitest'
import { buildMealDetail, parseMealDetail, type AddedItem, type ByEyeChange } from './mealDetail'
import type { OtherItem } from './mealOther'

describe('meal detail', () => {
  it('round trips a built detail', () => {
    const other: OtherItem[] = [{ key: 'other-1', kind: 'food', foodId: 'food-1', grams: 125 }]
    const detail = buildMealDetail({
      mains: new Map([['ingredient-1', 140]]),
      lines: new Map([['main:food-1:user-1', 50]]),
      other,
    })

    expect(parseMealDetail(detail)).toEqual(detail)
  })

  it('round trips los cambios de cantidades a ojo', () => {
    const byEye: ByEyeChange[] = [{ foodId: 'bread', userId: 'user-1', grams: 75 }]
    const detail = buildMealDetail({ mains: new Map(), lines: new Map(), other: [], byEye })
    expect(parseMealDetail(detail)).toEqual(detail)
  })

  it('rejects invalid input and quantities', () => {
    expect(parseMealDetail('x')).toBeNull()
    expect(parseMealDetail({ v: 2 })).toBeNull()
    expect(parseMealDetail({ v: 1, mains: { a: -1 }, lines: {}, other: [] })).toBeNull()
    expect(parseMealDetail({ v: 1, mains: { a: Number.NaN }, lines: {}, other: [] })).toBeNull()
  })

  it('preserves a cooked dish and its lines', () => {
    const dish: OtherItem = {
      key: 'dish-1',
      kind: 'dish',
      dishId: 'dish-id',
      lines: [{ key: 'dish-1:0', foodId: 'food-id', name: 'Rice', grams: 80, counts: true }],
    }
    const parsed = parseMealDetail(buildMealDetail({ mains: new Map(), lines: new Map(), other: [dish] }))

    expect(parsed?.other).toEqual([dish])
  })

  it('defaults added for older details', () => {
    expect(parseMealDetail({ v: 1, mains: {}, lines: {}, other: [] })).toEqual({
      v: 1,
      mains: {},
      lines: {},
      other: [],
      added: [],
      finished: [],
      byEye: [],
    })
  })

  it('guarda los alimentos que se marcaron «Se acabó»', () => {
    const detail = buildMealDetail({ mains: new Map(), lines: new Map(), other: [], finished: ['espinacas'] })

    expect(parseMealDetail(detail)?.finished).toEqual(['espinacas'])
  })

  it('preserves added items with replacement references', () => {
    const added: AddedItem[] = [{ key: 'new-1', userId: 'user-1', foodId: 'food-1', grams: 30, replaces: 'main:user-1:ingredient-1' }]
    const detail = buildMealDetail({ mains: new Map(), lines: new Map(), other: [], added })

    expect(parseMealDetail(detail)?.added).toEqual(added)
  })
})

import { describe, expect, it } from 'vitest'
import { dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { buildDayView } from './dayView'
import { shoppingListFor, shoppingNeedsFor } from './shoppingAssemble'
import type { ShoppingStatic, ShoppingStock } from './shoppingWeek'
import type { StockItem } from './stock'

const data = dayData()
const views = (dates: string[]) => dates.map((date) => ({ date, view: buildDayView(data, date) }))
const chicken = (quantity: number): StockItem => ({
  id: 's1',
  foodId: FOODS.pollo.id,
  dishId: null,
  location: 'freezer',
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01',
  quantity,
})
const statics = (before: string[]): ShoppingStatic => ({
  monday: '2026-11-09',
  scope: 'week',
  range: { mondays: ['2026-11-09'], dates: ['2026-11-09'], end: '2026-11-15', canSpan: false },
  data,
  views: views(['2026-11-09']),
  before: views(before),
  after: [],
})
const chickenToBuy = (week: ShoppingStatic) => {
  const stock: ShoppingStock = { stock: [chicken(1000)], purchases: [], presence: new Map(), extras: [], skips: [] }
  const list = shoppingListFor({
    needs: shoppingNeedsFor(week, stock, '2026-11-02'),
    statics: week,
    stock,
    foods: new Map(data.foods.map((food) => [food.id, food])),
    today: '2026-11-02',
    marginPct: 0,
  })
  return list.stores.flatMap((store) => store.rows).find((row) => row.foodId === FOODS.pollo.id)?.toBuy?.grams ?? 0
}

describe('lista de una semana futura', () => {
  it('no cuenta como que sigue en casa lo que se comerá hasta entonces', () => {
    expect(chickenToBuy(statics([]))).toBe(0)
    expect(chickenToBuy(statics(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']))).toBeGreaterThan(0)
  })
})

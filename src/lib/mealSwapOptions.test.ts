import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, LENTEJAS_CON_POLLO } from '@/test/dayFixtures'
import type { StockItem } from '@/lib/stock'
import { SAME_KIND_GROUP, swapOptions } from './mealSwapOptions'

const stockOf = (id: string, foodId: string): StockItem => ({
  id,
  foodId,
  dishId: null,
  location: 'fridge',
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity: 500,
})
// Una proteína y un hidrato en casa, y una sobra que no debe salir.
const view = buildDayView(
  dayData({
    stock: [
      stockOf('s1', FOODS.pollo.id),
      stockOf('s2', FOODS.arroz.id),
      { ...stockOf('s3', ''), foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 3 },
    ],
  }),
  DAY,
)

describe('swapOptions', () => {
  it('solo alimentos, ni platos ni sobras', () => {
    const options = swapOptions(view)
    expect(options.length).toBeGreaterThan(0)
    expect(options.every((option) => option.value.startsWith('food:'))).toBe(true)
  })

  it('no ofrece cambiar un alimento por sí mismo', () => {
    const options = swapOptions(view, 'protein', FOODS.pollo.id)
    expect(options.some((option) => option.value === `food:${FOODS.pollo.id}`)).toBe(false)
    expect(swapOptions(view, 'protein').some((option) => option.value === `food:${FOODS.pollo.id}`)).toBe(true)
  })

  it('con un tipo, los de ese tipo van arriba en su grupo', () => {
    const options = swapOptions(view, 'protein')
    const same = options.filter((option) => option.group === SAME_KIND_GROUP)
    expect(same.length).toBeGreaterThan(0)
    expect(same.every((option) => view.catalog.foods.get(option.value.slice(5))?.category === 'protein')).toBe(true)
    expect(options.indexOf(same[0])).toBe(0)
    expect(options.slice(0, same.length)).toEqual(same)
  })
})

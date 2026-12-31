import { describe, expect, it } from 'vitest'
import { FOODS } from '@/test/dayFixtures'
import type { FoodSwap } from './foodEquivalence'
import type { Food } from './foods'
import { buildShoppingList } from './shoppingList'
import type { FoodNeed, NeedsResult } from './shoppingNeeds'
import type { StockItem } from './stock'

const base: Food = { ...FOODS.whey, units: [], mercadonaProduct: null, purchaseStepG: 10, purchaseUnitId: null, stockMode: 'weighed', keeping: 'freezes', store: 'greengrocer' }
const fresh: Food = { ...base, id: 'fresh', name: 'Espárragos', equivalenceGroup: 'g' }
const frozen: Food = { ...base, id: 'frozen', name: 'Espárragos congelados', equivalenceGroup: 'g' }
const foods = new Map([fresh, frozen].map((food) => [food.id, food]))

const need: FoodNeed = {
  foodId: 'fresh',
  grams: 250,
  scalableGrams: 250,
  toTaste: false,
  notes: [],
  firstDate: '2026-11-02',
  uses: [
    { date: '2026-11-02', meal: 'lunch', dishName: null, grams: 100 },
    { date: '2026-11-04', meal: 'dinner', dishName: null, grams: 150 },
  ],
}
const needs: NeedsResult = { needs: new Map([['fresh', need]]), byWeek: new Map(), coveredMeals: [], peopleWithoutTarget: [] }
const stock = (grams: number): StockItem[] => [
  { id: 's', foodId: 'frozen', dishId: null, location: 'freezer', openedOn: null, listWeek: null, createdAt: '2026-11-01', quantity: grams },
]
const list = (grams: number, swaps: FoodSwap[] = []) =>
  buildShoppingList({ needs, foods, stock: stock(grams), purchases: [], mondays: ['2026-11-02'], swaps, marginPct: 0 })
const rowOf = (result: ReturnType<typeof list>) => result.stores[0]?.rows[0]
const swap = (accepted: boolean, rejectedGrams = 0): FoodSwap => ({ foodId: 'fresh', useFoodId: 'frozen', accepted, rejectedGrams })

describe('equivalentes en la lista de la compra', () => {
  it('propone sin cambiar nada', () => {
    const row = rowOf(list(120))
    expect(row.toBuy?.grams).toBe(250)
    expect(row.swap).toEqual({ foodId: 'frozen', name: 'Espárragos congelados', grams: 100, available: 120, frozen: true, accepted: false })
  })

  it('aceptado, cubre las primeras comidas y se compra el resto', () => {
    const row = rowOf(list(120, [swap(true)]))
    expect(row.toBuy?.grams).toBe(150)
    expect(row.swap?.accepted).toBe(true)
  })

  it('si lo cubre todo, la fila sale de la compra', () => {
    const result = list(400, [swap(true)])
    expect(result.stores).toEqual([])
    expect(result.covered).toMatchObject([{ foodId: 'fresh', via: { name: 'Espárragos congelados', grams: 250 } }])
  })

  it('con lo que se compra en su semana, suma lo que el equivalente cubre en cada una', () => {
    const weekly = new Map(foods).set('fresh', { ...fresh, keeping: 'weekly' })
    const week = (grams: number, date: string): FoodNeed => ({ ...need, grams, scalableGrams: grams, firstDate: date, uses: [{ date, meal: 'lunch', dishName: null, grams }] })
    const result = buildShoppingList({
      needs: {
        ...needs,
        byWeek: new Map([
          ['2026-11-02', new Map([['fresh', week(100, '2026-11-02')]])],
          ['2026-11-09', new Map([['fresh', week(150, '2026-11-09')]])],
        ]),
      },
      foods: weekly,
      stock: stock(400),
      purchases: [],
      mondays: ['2026-11-02', '2026-11-09'],
      swaps: [swap(true)],
      marginPct: 0,
    })
    expect(result.covered).toMatchObject([{ foodId: 'fresh', inStock: 0, via: { grams: 250, available: 400 } }])
  })

  it('sin llegar a una comida, aceptado descuenta lo que haya', () => {
    expect(rowOf(list(40)).swap?.grams).toBe(0)
    expect(rowOf(list(40, [swap(true)])).toBuy?.grams).toBe(210)
  })

  it('rechazado no se repite hasta que hay más', () => {
    expect(rowOf(list(120, [swap(false, 120)])).swap).toBeUndefined()
    expect(rowOf(list(200, [swap(false, 120)])).swap?.accepted).toBe(false)
  })

  it('sin equivalentes en casa no dice nada', () => {
    expect(rowOf(list(0)).swap).toBeUndefined()
  })
})

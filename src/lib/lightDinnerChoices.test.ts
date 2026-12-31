import { describe, expect, it } from 'vitest'
import { lightDinnerOffer } from '@/lib/compensation'
import { buildDayView, type DayView } from '@/lib/dayView'
import { dinnerKey, lightMacros } from '@/lib/lightDinner'
import { editedDinner, fitsFree, freeAmount } from '@/lib/lightDinnerEdit'
import { freeGrams } from '@/lib/lightDinnerStock'
import type { StockItem } from '@/lib/stock'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, makeFood } from '@/test/dayFixtures'

const NOW = new Date(`${DAY}T08:00:00`)

const other = { category: 'other' as const }
const YOGUR = makeFood('f-yp', 'Yogur proteico natural', 60, 10, 4, 0, other)
const ATUN = makeFood('f-atun', 'Atún al natural', 100, 23, 0, 1, { units: [{ id: 'u-lata', name: 'lata', grams: 60 }], portionUnitId: 'u-lata' })
const TOMATE = makeFood('f-tomate', 'Tomate', 20, 1, 3, 0, other)
const JUDIAS = makeFood('f-judias', 'Judías verdes', 31, 2, 5, 0, other)
const MANZANA = makeFood('f-manzana', 'Manzana', 52, 0.3, 14, 0.2, other)
const BREAD = makeFood('f-pan-c', 'Pan de centeno', 240, 9, 44, 2, { category: 'carb', units: [{ id: 'u-reb', name: 'rebanada', grams: 30 }], portionUnitId: 'u-reb' })
const EXTRA = [YOGUR, ATUN, TOMATE, JUDIAS, MANZANA, BREAD]

const stockOf = (foodId: string, quantity: number): StockItem => ({
  id: `s-${foodId}`,
  foodId,
  dishId: null,
  location: 'fridge',
  openedOn: null,
  listWeek: null,
  createdAt: `${DAY}T00:00:00Z`,
  quantity,
})
const HOME = [stockOf(YOGUR.id, 500), stockOf(ATUN.id, 240), stockOf(TOMATE.id, 400), stockOf(JUDIAS.id, 400), stockOf(MANZANA.id, 450), stockOf(BREAD.id, 300)]

function viewWith(stock = HOME, grams = new Map<string, number>(), kcal = 1800): DayView {
  const data = dayData({
    foods: [...Object.values(FOODS), ...EXTRA],
    stock,
    confirmations: [
      { date: DAY, meal: 'breakfast', missing: [], logs: [{ userId: 'u1', status: 'free', awaySize: null, macros: { kcal, protein: 40, carbs: 0, fat: 0 } }] },
    ],
  })
  return { ...buildDayView(data, DAY), reserved: { date: DAY, grams, blocked: new Set() } }
}
const offerOf = (view: DayView) => lightDinnerOffer(view, 'u1', DAY, NOW)!
const namesOf = (view: DayView) => offerOf(view).built.map((dinner) => dinner.name)

describe('cenas ligeras montadas', () => {
  it('junta proteína con verdura, o fruta si es un lácteo, sin pasar del tope de kcal', () => {
    const view = viewWith()
    const { built } = offerOf(view)
    // Yogur con manzana y atún con cada verdura.
    expect(built).toHaveLength(3)
    for (const dinner of built) {
      const ids = dinner.items.map((item) => item.foodId)
      const sides = ids.includes(YOGUR.id) ? [MANZANA.id] : [TOMATE.id, JUDIAS.id]
      expect(ids.some((id) => sides.includes(id))).toBe(true)
      expect(ids.includes(YOGUR.id) !== ids.includes(ATUN.id)).toBe(true)
      expect(lightMacros(view, dinner.items).kcal).toBeLessThanOrEqual(255)
    }
    // Las primeras no repiten proteína.
    expect(new Set(built.slice(0, 2).map((dinner) => dinner.items[0].foodId)).size).toBe(2)
  })

  it('solo usa lo libre', () => {
    // Tomate reservado entero y solo queda una lata libre.
    const view = viewWith(HOME, new Map([[TOMATE.id, 400], [ATUN.id, 180]]))
    for (const dinner of offerOf(view).built) {
      expect(dinner.items.map((item) => item.foodId)).not.toContain(TOMATE.id)
      expect(fitsFree(view, dinner)).toBe(true)
    }
    expect(offerOf(view).built.flatMap((dinner) => dinner.items).filter((item) => item.foodId === ATUN.id).every((item) => item.grams === 60)).toBe(true)
  })

  it('es determinista y no repite combinación', () => {
    const view = viewWith()
    const keys = offerOf(view).built.map(dinnerKey)
    expect(new Set(keys).size).toBe(keys.length)
    expect(namesOf(viewWith([...HOME].reverse()))).toEqual(namesOf(view))
  })

  it('propone lo mismo que la primera de la lista y recompone el día con la elegida', () => {
    const view = viewWith()
    const { built, compose } = offerOf(view)
    const first = compose(built[0])
    const second = compose(built[1])
    expect(first.meals.find((meal) => meal.light)!.light).toEqual(built[0])
    const difference = lightMacros(view, built[1].items).kcal - lightMacros(view, built[0].items).kcal
    expect(second.afterKcal - first.afterKcal).toBeCloseTo(difference, 5)
  })

  it('sin stock libre no monta nada', () => {
    const { own, built } = offerOf(viewWith([]))
    expect([...own, ...built]).toEqual([])
  })

  it('al editar conserva el nombre con los mismos alimentos y dice si cambió', () => {
    const view = viewWith()
    const origin = offerOf(view).built[0]
    const same = editedDinner(view, origin, origin.items)
    expect(same).toEqual({ light: origin, edited: false })
    const more = editedDinner(view, origin, origin.items.map((item, index) => (index === 0 ? { ...item, grams: item.grams - 10 } : item)))
    expect(more.edited).toBe(true)
    expect(more.light.name).toBe(origin.name)
    expect(editedDinner(view, origin, [{ foodId: MANZANA.id, grams: 100 }]).light.name).toBe('Manzana')
    expect(fitsFree(view, { name: 'x', items: [{ foodId: ATUN.id, grams: freeGrams(view, ATUN) + 5, units: null }] })).toBe(false)
  })

  it('dice lo libre en la unidad del alimento', () => {
    expect(freeAmount(ATUN, 240)).toEqual({ value: '4', unit: 'latas' })
    expect(freeAmount(TOMATE, 420.6)).toEqual({ value: '420', unit: 'g' })
    expect(freeAmount(TOMATE, Infinity)).toBeNull()
  })
})

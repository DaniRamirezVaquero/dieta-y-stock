import { describe, expect, it } from 'vitest'
import { FOOD_MAP, dishItem, ingredient, makeDiet, makeDish, option, slot } from '@/test/dayFixtures'
import { buildDayMenu } from './dayMenu'
import type { Catalog } from './dayPortions'
import type { DayView } from './dayView'
import { adjustMacros, byEyeOfMeal, byEyeRows } from './mealByEye'
import { ZERO_MACROS } from './nutrition'
import type { Food } from './foods'

const date = '2026-11-03'
const presenceFood = (id: string, name: string, kcal: number, extra: Partial<Food> = {}): Food => ({
  ...FOOD_MAP.values().next().value!, id, name, kcal, protein: 0, carbs: 0, fat: 0,
  stockMode: 'presence', isStaple: false, ...extra,
})
const makeEntry = (foods: Array<{ food: Food; grams: number | null; countsKcal?: boolean; basis?: 'serving' | 'batch' }>) => {
  const dish = makeDish('d-eye', 'Acompañamiento', foods.map(({ food, grams, countsKcal = true, basis = 'serving' }) =>
    ingredient(food, { role: 'peripheral', amount: grams, basis, countsKcal }),
  ))
  const diet = makeDiet('d-eye', '2026-11-03', [slot('lunch', [option('Comida', [dishItem(dish)])])])
  const entry = buildDayMenu(new Map([[diet.id, diet]]), [diet], date)[0]
  const catalog: Catalog = { foods: new Map([...FOOD_MAP, ...foods.map(({ food }) => [food.id, food] as [string, Food])]), dishes: new Map([[dish.id, dish]]) }
  return { entry, catalog }
}

describe('byEyeOfMeal', () => {
  it('marca aguacate por encima del umbral y espinacas por debajo', () => {
    const spinach = presenceFood('spinach', 'Espinacas', 24)
    const avocado = presenceFood('avocado', 'Aguacate', 160)
    const { entry, catalog } = makeEntry([{ food: spinach, grams: 50 }, { food: avocado, grams: 60 }])
    expect(byEyeOfMeal({ entry, catalog, diners: 2, mainFoodIds: new Set() })).toEqual([
      { foodId: 'avocado', name: 'Aguacate', grams: 60, kcal: 96, field: true },
      { foodId: 'spinach', name: 'Espinacas', grams: 50, kcal: 12, field: false },
    ])
  })

  it('no crea campo si no cuenta en kcal y divide las líneas de tanda por comensales', () => {
    const nuts = presenceFood('nuts', 'Frutos secos', 600)
    const greens = presenceFood('greens', 'Verduras', 20)
    const { entry, catalog } = makeEntry([
      { food: nuts, grams: 50, countsKcal: false },
      { food: greens, grams: 100, basis: 'batch' },
    ])
    expect(byEyeOfMeal({ entry, catalog, diners: 2, mainFoodIds: new Set() })).toEqual([
      { foodId: 'nuts', name: 'Frutos secos', grams: 50, kcal: 300, field: false },
      { foodId: 'greens', name: 'Verduras', grams: 50, kcal: 10, field: false },
    ])
  })

  it('excluye las principales indicadas, básicos y alimentos pesados', () => {
    const primary = presenceFood('primary', 'Principal', 100)
    const staple = presenceFood('staple', 'Sal', 0, { isStaple: true })
    const weighed = presenceFood('weighed', 'Patata pesada', 80, { stockMode: 'weighed' })
    const { entry, catalog } = makeEntry([{ food: primary, grams: 100 }, { food: staple, grams: 1 }, { food: weighed, grams: 100 }])
    expect(byEyeOfMeal({ entry, catalog, diners: 2, mainFoodIds: new Set(['primary']) })).toEqual([])
  })
})

describe('byEyeRows', () => {
  const setup = () => {
    const bread = presenceFood('bread', 'Pan', 240, { stockMode: 'by_pack' })
    const avocado = presenceFood('avo', 'Aguacate', 160)
    const ham = presenceFood('ham', 'Jamón', 120, { stockMode: 'by_pack' })
    const staple = presenceFood('staple', 'Sal', 0, { isStaple: true })
    const dish = makeDish('d-eye-rows', 'Desayuno', [
      ingredient(staple, { role: 'staple', amount: 1 }),
    ])
    const diet = makeDiet('d-rows', date, [slot('breakfast', [option('Desayuno', [dishItem(dish),
      { id: 'bread-line', dishId: null, foodId: bread.id, name: bread.name, amount: 2, unitName: 'rebanadas', unitGrams: 30 },
      { id: 'avo-line', dishId: null, foodId: avocado.id, name: avocado.name, amount: 0.25, unitName: 'aguacate', unitGrams: 80 },
      { id: 'ham-line', dishId: null, foodId: ham.id, name: ham.name, amount: 20, unitName: null, unitGrams: null },
    ])])])
    const menu = buildDayMenu(new Map([[diet.id, diet]]), [diet], date)
    const users = ['u1', 'u2']
    const people = users.map((userId) => ({ member: { userId }, menu, portions: null, awayMeals: [] }))
    const view = { menu, people, catalog: { foods: new Map([...FOOD_MAP.values(), bread, avocado, ham, staple].map((food) => [food.id, food] as [string, Food])), dishes: new Map([[dish.id, dish]]) }, stock: [{ foodId: 'bread', quantity: 1 }, { foodId: 'ham', quantity: 0 }], presence: new Map([['avo', { foodId: 'avo', inStock: false, listWeek: null }]]) } as unknown as DayView
    return { view, users }
  }

  it('incluye presence y by_pack con dos personas y unidades', () => {
    const { view, users } = setup()
    const rows = byEyeRows(view, 'breakfast', users)
    expect(rows.map(({ foodId, people, canFinish }) => [foodId, people.length, canFinish])).toEqual([['avo', 2, false], ['ham', 2, false], ['bread', 2, true]])
    expect(rows.find((row) => row.foodId === 'bread')?.people[0]).toEqual({ userId: 'u1', grams: 60, dishGrams: expect.any(Number), unit: { name: 'rebanadas', gramsPer: 30 } })
    expect(rows.find((row) => row.foodId === 'avo')?.people[0].unit).toEqual({ name: 'aguacate', gramsPer: 80 })
    expect(rows.some((row) => row.foodId === 'staple')).toBe(false)
    expect(byEyeRows(view, 'breakfast', users, new Set(['ham'])) .some((row) => row.foodId === 'ham')).toBe(false)
    expect(byEyeRows(view, 'breakfast', [])).toEqual([])
  })

  it('un suelto «a ojo» y «a gusto» sin plato gana fila con sus gramos estimados (issue 290)', () => {
    const { view, users } = setup()
    const looseDiet = makeDiet('loose-diet', date, [
      slot('breakfast', [
        option('Pan a gusto', [{ id: 'bread-line', dishId: null, foodId: 'bread', name: 'Pan', amount: null, unitName: null, unitGrams: null }]),
      ]),
    ])
    const menu = buildDayMenu(new Map([[looseDiet.id, looseDiet]]), [looseDiet], date)
    const looseView = { ...view, menu, people: view.people.map((person) => ({ ...person, menu })) }
    expect(byEyeRows(looseView, 'breakfast', users).find((row) => row.foodId === 'bread')?.people.map((person) => person.grams)).toEqual([40, 40])
  })

  it('reparte una línea batch entre quienes confirman', () => {
    const { view, users } = setup()
    const dish = makeDish('batch', 'Tanda', [ingredient(view.catalog.foods.get('bread')!, { amount: 120, basis: 'batch' })])
    const batchDiet = makeDiet('batch-diet', date, [slot('breakfast', [option('Tanda', [dishItem(dish)])])])
    const menu = buildDayMenu(new Map([[batchDiet.id, batchDiet]]), [batchDiet], date)
    const batchView = { ...view, menu, people: view.people.map((person) => ({ ...person, menu })), catalog: { ...view.catalog, dishes: new Map([[dish.id, dish]]) } }
    expect(byEyeRows(batchView, 'breakfast', users).find((row) => row.foodId === 'bread')?.people.map((person) => person.grams)).toEqual([60, 60])
  })
})

describe('adjustMacros', () => {
  const food = presenceFood('f', 'Pan', 200, { protein: 10, carbs: 20, fat: 5 })
  it.each([
    { base: { kcal: 100, protein: 10, carbs: 10, fat: 5 }, planned: 50, actual: 100, expected: { kcal: 200, protein: 15, carbs: 20, fat: 7.5 } },
    { base: { kcal: 100, protein: 10, carbs: 10, fat: 5 }, planned: 100, actual: 50, expected: { kcal: 0, protein: 5, carbs: 0, fat: 2.5 } },
    { base: ZERO_MACROS, planned: 100, actual: 0, expected: ZERO_MACROS },
  ])('ajusta $planned → $actual sin valores negativos', ({ base, planned, actual, expected }) => {
    expect(adjustMacros(base, food, planned, actual)).toEqual(expected)
  })
})

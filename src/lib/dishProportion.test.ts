import { describe, expect, it } from 'vitest'
import { FOOD_MAP, dishItem, ingredient, main, makeDiet, makeDish, makeFood, makeProfile, makeTarget, option, slot } from '@/test/dayFixtures'
import { buildDayMenu } from './dayMenu'
import { computeDayPortions, dishFixedLines, fixedLines, type Catalog, type PersonInput } from './dayPortions'
import { proportionPlan } from './dishProportion'
import type { Dish } from './dishes'
import type { Food } from './foods'

const CALABACIN = makeFood('f-calabacin', 'Calabacín', 20, 1.5, 3, 0.2, { category: 'other' })
const PATATA = FOOD_MAP.get('f-patata') as Food
const foods = new Map<string, Food>([...FOOD_MAP, [CALABACIN.id, CALABACIN]])

// Receta: 200 g de patata + 200 g de calabacín (cuenta en macros) + aceite básico. Ración total entre 200 y 400 g.
const PURE: Dish = {
  ...makeDish('d-pure', 'Puré de calabacín', [
    main(PATATA, 'main_carb'),
    ingredient(CALABACIN, { role: 'peripheral', amount: 200, basis: 'serving', countsKcal: true }),
    ingredient(FOOD_MAP.get('f-aove') as Food, { role: 'staple' }),
  ]),
  proportion: { referenceG: 200, minTotalG: 200, maxTotalG: 400 },
}
const catalog: Catalog = { foods, dishes: new Map([[PURE.id, PURE]]) }
const diet = makeDiet('d1', '2026-10-26', [slot('lunch', [option(PURE.name, [dishItem(PURE)])])])
const menu = buildDayMenu(new Map([[diet.id, diet]]), [diet], '2026-11-03')
const person = (carbsG: number): PersonInput => ({
  userId: 'u',
  target: makeTarget(2000, 100, 60, carbsG),
  profile: makeProfile('u', { lunchSharePct: 100 }),
})

describe('proportionPlan', () => {
  it('suma los macros del seguidor a los de la principal y pasa la ración total a gramos de la principal', () => {
    const plan = proportionPlan(PURE, foods)!
    expect(plan.food.carbs).toBeCloseTo(17 + 3, 5)
    expect(plan.min).toBeCloseTo(100, 5)
    expect(plan.max).toBeCloseTo(200, 5)
    expect(plan.followers).toHaveLength(1)
  })

  it('sin la marca, o con dos principales, no hay plan', () => {
    expect(proportionPlan({ ...PURE, proportion: null }, foods)).toBeNull()
    const two = { ...PURE, ingredients: [...PURE.ingredients, main(FOOD_MAP.get('f-pollo') as Food, 'main_protein')] }
    expect(proportionPlan(two, foods)).toBeNull()
  })
})

describe('computeDayPortions con proporción fija', () => {
  it('con hidratos de sobra el plato llega a su ración máxima y el calabacín va en la misma proporción', () => {
    const mains = computeDayPortions(menu, person(400), catalog, 1).meals.lunch!.mains
    const patata = mains.find((item) => item.foodId === PATATA.id)!
    const calabacin = mains.find((item) => item.foodId === CALABACIN.id)!
    expect(patata.grams).toBeLessThanOrEqual(200)
    expect(patata.grams + calabacin.grams).toBeLessThanOrEqual(400)
    expect(calabacin.grams).toBe(patata.grams)
  })

  it('con pocos hidratos escala el plato entero, no solo la patata', () => {
    const mains = computeDayPortions(menu, person(40), catalog, 1).meals.lunch!.mains
    const patata = mains.find((item) => item.foodId === PATATA.id)!
    const calabacin = mains.find((item) => item.foodId === CALABACIN.id)!
    expect(patata.grams).toBeGreaterThanOrEqual(100)
    expect(calabacin.grams).toBe(patata.grams)
  })

  it('el seguidor ya no sale como línea fija, pero el básico sí', () => {
    const names = fixedLines(menu[0], catalog).map((line) => line.foodName)
    expect(names).toEqual(['AOVE'])
    expect(dishFixedLines(menu[0], catalog).map((line) => line.foodName)).toEqual(['AOVE'])
  })

  it('sus macros cuentan el calabacín una sola vez', () => {
    const lunch = computeDayPortions(menu, person(40), catalog, 1).meals.lunch!
    const grams = lunch.mains.find((item) => item.foodId === PATATA.id)!.grams
    expect(lunch.macros.carbs).toBeCloseTo((grams * (17 + 3)) / 100, 1)
  })

  it('un periférico básico de despensa no escala: sigue siendo línea fija', () => {
    const oil = ingredient(makeFood('f-oil', 'Aceite', 900, 0, 0, 100, { category: 'other', isStaple: true }), {
      role: 'peripheral',
      amount: 10,
      basis: 'serving',
    })
    const dish: Dish = { ...PURE, ingredients: [...PURE.ingredients, oil] }
    const withOil: Catalog = { foods: new Map([...foods, ['f-oil', makeFood('f-oil', 'Aceite', 900, 0, 0, 100, { isStaple: true })]]), dishes: new Map([[dish.id, dish]]) }
    expect(proportionPlan(dish, withOil.foods)!.followers.map((item) => item.food.id)).toEqual([CALABACIN.id])
    expect(fixedLines(menu[0], withOil).map((line) => line.foodName)).toContain('Aceite')
  })

  it('si el plato deja de cumplir la proporción (dos principales), sus periféricos vuelven a ser fijos', () => {
    const broken: Dish = { ...PURE, ingredients: [...PURE.ingredients, main(FOOD_MAP.get('f-pollo') as Food, 'main_protein')] }
    const cat: Catalog = { foods, dishes: new Map([[broken.id, broken]]) }
    expect(fixedLines(menu[0], cat).map((line) => line.foodName)).toContain('Calabacín')
  })

  it('marca si el seguidor cuenta en los macros, para no sumarlo al corregir lo comido', () => {
    const quiet = { ...PURE, ingredients: PURE.ingredients.map((item) => (item.foodId === CALABACIN.id ? { ...item, countsKcal: false } : item)) }
    const cat: Catalog = { foods, dishes: new Map([[quiet.id, quiet]]) }
    const mains = computeDayPortions(menu, person(40), cat, 1).meals.lunch!.mains
    expect(mains.find((item) => item.foodId === CALABACIN.id)?.countsKcal).toBe(false)
  })
})

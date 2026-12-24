import { describe, expect, it } from 'vitest'
import { FOOD_MAP, FOODS, DISHES, LENTEJAS_CON_POLLO, dishItem, foodItem, makeDiet, makeProfile, makeTarget, option, slot } from '@/test/dayFixtures'
import { buildDayMenu } from './dayMenu'
import { computeDayPortions, fixedLines, type Catalog, type PersonInput } from './dayPortions'
import type { DietItem } from './diets'
import { buildCookingCard } from './cookingCard'
import { formatItem } from './diets'
import { computeNeeds } from './shoppingNeeds'
import { buildDayView } from './dayView'
import { dayData } from '@/test/dayData'
import { mealFoodIds } from './mealNeeds'

const DATE = '2026-11-03'
const CATALOG: Catalog = { foods: FOOD_MAP, dishes: DISHES }

const loose = (foodId: string, mainRole: DietItem['mainRole'], id = `i-${foodId}`): DietItem => ({
  ...foodItem(Object.values(FOODS).find((food) => food.id === foodId)!, null),
  id,
  mainRole,
})

const menuWith = (items: DietItem[]) => {
  const diet = makeDiet('dX', '2026-11-02', [slot('snack', [option('Merienda', items)])])
  return buildDayMenu(new Map([[diet.id, diet]]), [diet], DATE)
}

const person = (proteinG: number, carbsG = 100): PersonInput => ({
  userId: 'u',
  target: makeTarget(2000, proteinG, 70, carbsG),
  profile: makeProfile('u'),
})

describe('alimento suelto con papel', () => {
  it('es una principal que se ajusta a cada persona y deja de ser línea fija', () => {
    const menu = menuWith([loose(FOODS.pollo.id, 'main_protein')])
    const low = computeDayPortions(menu, person(30), CATALOG, 1)
    const high = computeDayPortions(menu, person(45), CATALOG, 1)
    const main = low.meals.snack!.mains[0]
    expect(main).toMatchObject({ foodId: FOODS.pollo.id, role: 'main_protein', loose: true })
    expect(main.ingredientId).toBe(`loose:${FOODS.pollo.id}`)
    expect(high.meals.snack!.mains[0].grams).toBeGreaterThan(main.grams)
    expect(fixedLines(menu[0], CATALOG)).toEqual([])
  })

  it('no cuenta dos veces: los macros salen solo de la principal', () => {
    const result = computeDayPortions(menuWith([loose(FOODS.pollo.id, 'main_protein')]), person(30), CATALOG, 1)
    const { grams } = result.meals.snack!.mains[0]
    expect(result.meals.snack!.macros.protein).toBeCloseTo((grams * FOODS.pollo.protein) / 100, 5)
  })

  it('sin papel (fijo) sigue siendo línea fija, con su ración estimada si procede', () => {
    const menu = menuWith([loose(FOODS.pollo.id, null)])
    const result = computeDayPortions(menu, person(30), CATALOG, 1)
    expect(result.meals.snack!.mains).toEqual([])
    expect(fixedLines(menu[0], CATALOG)).toHaveLength(1)
  })

  it('convive con las principales de un plato sin repetir claves', () => {
    const menu = menuWith([dishItem(LENTEJAS_CON_POLLO), loose(FOODS.pollo.id, 'main_protein')])
    const result = computeDayPortions(menu, person(60, 100), CATALOG, 1)
    const ids = result.meals.snack!.mains.map((main) => main.ingredientId)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('alimento suelto con papel: consumidores', () => {
  const menu = menuWith([dishItem(LENTEJAS_CON_POLLO), loose(FOODS.pan.id, 'main_carb')])

  it('entra en lo que se come de la comida (avisos y «falta para mañana»)', () => {
    expect(mealFoodIds(menu[0], CATALOG).has(FOODS.pan.id)).toBe(true)
  })

  it('sale en la ficha y no pesa en el reparto de la olla', () => {
    const big = computeDayPortions(menu, person(60, 200), CATALOG, 2)
    const small = { ...computeDayPortions(menu, person(60, 200), CATALOG, 2), userId: 'v' }
    const withoutBread = buildCookingCard(menu[0], [big, small], CATALOG)
    expect(withoutBread.lines.some((line) => line.foodId === FOODS.pan.id)).toBe(true)
    const moreBread = {
      ...small,
      meals: {
        snack: {
          ...small.meals.snack!,
          mains: small.meals.snack!.mains.map((main) => (main.loose ? { ...main, grams: 500 } : main)),
        },
      },
    }
    expect(buildCookingCard(menu[0], [big, moreBread], CATALOG).potShare).toEqual(withoutBread.potShare)
  })
})

describe('formatItem', () => {
  it('con papel no dice «a gusto»', () => {
    expect(formatItem(loose(FOODS.pan.id, 'main_carb'))).toBe(FOODS.pan.name)
  })
})

describe('lista de la compra sin objetivo', () => {
  it('un suelto con papel sigue pidiéndose, sin cantidad', () => {
    const diet = makeDiet('dX', '2026-11-02', [slot('snack', [option('Merienda', [loose(FOODS.pan.id, 'main_carb')])])])
    const data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), profiles: [], measurements: [] })
    const result = computeNeeds({
      days: [{ date: DATE, view: buildDayView(data, DATE) }],
      batches: [],
      prepared: new Map(),
      today: DATE,
    })
    expect(result.needs.has(FOODS.pan.id)).toBe(true)
  })
})

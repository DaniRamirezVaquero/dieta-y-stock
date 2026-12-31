import { describe, expect, it } from 'vitest'
import { DISHES, FOOD_MAP, FOODS, ingredient, main, makeDiet, makeDish, makeProfile, makeTarget, option, slot, dishItem } from '@/test/dayFixtures'
import { buildDayMenu } from './dayMenu'
import { computeDayPortions, type Catalog, type DayPortions, type MainPortion } from './dayPortions'
import { ZERO_MACROS } from './nutrition'
import { buildServingSplit, scoops, servedFromPot, sharePhrase } from './servingShares'

const portion = (foodId: string, grams: number): MainPortion => ({
  ingredientId: `i-${foodId}`, foodId, foodName: foodId, role: 'main_protein', grams, units: null, unitName: null,
})
const dayOf = (userId: string, mains: MainPortion[]): DayPortions => ({
  userId,
  meals: { dinner: { meal: 'dinner', mains, macros: ZERO_MACROS } },
  shake: null,
  planned: ZERO_MACROS,
  target: ZERO_MACROS,
  shortfall: { protein: 0, carbs: 0 },
  shortfallReason: { protein: null, carbs: null },
  shakeSkipped: null,
})

const DATE = '2026-11-03'
function entryWith(extra: ReturnType<typeof ingredient>[]) {
  const dish = makeDish('d-x', 'Plato', [main(FOODS.pollo, 'main_protein'), ...extra])
  const diet = makeDiet('d1', '2026-10-26', [slot('dinner', [option('Plato', [dishItem(dish)])])])
  const catalog: Catalog = { foods: FOOD_MAP, dishes: new Map([...DISHES, [dish.id, dish]]) }
  const entry = buildDayMenu(new Map([[diet.id, diet]]), [diet], DATE).find((item) => item.meal === 'dinner')!
  return { entry, catalog }
}
const serving = (food: (typeof FOODS)[keyof typeof FOODS], amount: number, extra = {}) =>
  ingredient(food, { amount, basis: 'serving', ...extra })

describe('buildServingSplit', () => {
  it('suma el mismo alimento principal y reparte en porcentajes que suman 100', () => {
    const { entry, catalog } = entryWith([])
    const split = buildServingSplit(entry, [dayOf('a', [portion('f-pollo', 100), portion('f-pollo', 80)]), dayOf('b', [portion('f-pollo', 120)])], catalog)
    expect(split.shares).toHaveLength(1)
    expect(split.shares[0].people).toEqual([
      { userId: 'a', grams: 180, pct: 60 },
      { userId: 'b', grams: 120, pct: 40 },
    ])
    expect(split.rest).toBe(false)
  })

  it('lo fijo igual para todos va a «el resto»; los básicos, lo de la tanda y lo que es a gusto no cuentan', () => {
    const { entry, catalog } = entryWith([
      serving(FOODS.zanahoria, 80),
      ingredient(FOODS.aove, { role: 'staple', amount: 10 }),
      ingredient(FOODS.yogur, { amount: 300, basis: 'batch' }),
      ingredient(FOODS.pavo, {}),
    ])
    const split = buildServingSplit(entry, [dayOf('a', [portion('f-pollo', 100)]), dayOf('b', [portion('f-pollo', 100)])], catalog)
    expect(split.shares.map((share) => share.foodId)).toEqual(['f-pollo'])
    expect(split.rest).toBe(true)
  })

  it('sin principales, lo fijo igual no deja ningún alimento que repartir', () => {
    const { entry, catalog } = entryWith([serving(FOODS.zanahoria, 80)])
    const split = buildServingSplit(entry, [dayOf('a', []), dayOf('b', [])], catalog)
    expect(split.shares).toEqual([])
  })

  it('lo que come solo uno sale 100/0', () => {
    const { entry, catalog } = entryWith([])
    const split = buildServingSplit(entry, [dayOf('a', [portion('f-pollo', 100)]), dayOf('b', [portion('f-pavo', 100)])], catalog)
    expect(split.shares.map((share) => share.people.map((item) => item.pct))).toEqual([[100, 0], [0, 100]])
  })

  it('funciona con raciones calculadas por el motor', () => {
    const { entry, catalog } = entryWith([])
    const portions = ['a', 'b'].map((userId, index) =>
      computeDayPortions([entry], { userId, target: makeTarget(2600 - index * 900, 120, 70, 290), profile: makeProfile(userId) }, catalog, 2),
    )
    const [pollo] = buildServingSplit(entry, portions, catalog).shares
    expect(pollo.people[0].pct + pollo.people[1].pct).toBe(100)
  })
})

describe('sharePhrase', () => {
  const two = (a: number) => [{ name: 'Ana', pct: a }, { name: 'Luis', pct: 100 - a }]
  it.each([
    [50, 'A partes iguales'],
    [55, 'Casi a medias, algo más para Ana'],
    [40, 'Un poco más de la mitad para Luis'],
    [66, 'Unos dos tercios para Ana'],
    [72, 'Algo más de dos tercios para Ana'],
    [90, 'Casi todo para Ana'],
    [100, 'Solo para Ana'],
    [0, 'Solo para Luis'],
  ])('%i %% → %s', (pct, text) => expect(sharePhrase(two(pct))).toBe(text))

  it('con tres personas no hay frase', () => {
    expect(sharePhrase([...two(50), { name: 'Eva', pct: 0 }])).toBeNull()
  })
})

describe('scoops', () => {
  it.each([
    [[58, 42], [4, 3]],
    [[60, 40], [3, 2]],
    [[50, 50], [1, 1]],
    [[100, 0], [1, 0]],
  ])('%j → %j', (pcts, expected) => expect(scoops(pcts)).toEqual(expected))

  it('no pasa de 8 con dos personas y da al menos uno a quien come', () => {
    for (let pct = 1; pct < 100; pct++) {
      const result = scoops([pct, 100 - pct])
      expect(result[0] + result[1]).toBeLessThanOrEqual(8)
      expect(Math.min(...result)).toBeGreaterThanOrEqual(1)
    }
  })

  it('con tres personas no pasa de 12', () => {
    const result = scoops([45, 35, 20])
    expect(result.reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(12)
    expect(result.every((value) => value >= 1)).toBe(true)
  })
})

describe('servedFromPot', () => {
  it.each(['Lentejas con pollo', 'PURÉ de calabaza', 'Crema de verduras', 'Judías blancas con chorizo', 'Guiso de ternera'])('%s va con cucharón', (name) => {
    expect(servedFromPot(['Ensalada', name])).toBe(true)
  })
  it.each(['Pollo con lentejas', 'Judías verdes con patata', 'Salmón', 'Crema catalana'])('%s va en platos', (name) => {
    expect(servedFromPot([name])).toBe(false)
  })
})

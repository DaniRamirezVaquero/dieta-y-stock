import { describe, expect, it } from 'vitest'
import {
  DISHES,
  FOOD_MAP,
  FOODS,
  LENTEJAS_CON_POLLO,
  dishItem,
  foodItem,
  ingredient,
  main,
  makeDiet,
  makeDish,
  makeProfile,
  makeTarget,
  option,
  slot,
  ZANAHORIA_SERVING,
  standardDiet,
} from '@/test/dayFixtures'
import { buildCookingCard, potGrams } from './cookingCard'
import { buildDayMenu, type MenuEntry } from './dayMenu'
import { computeDayPortions, type Catalog, type DayPortions, type MainPortion } from './dayPortions'
import { ZERO_MACROS } from './nutrition'

const DATE = '2026-11-03'

function setup(diet = standardDiet(), dishes = DISHES) {
  const catalog: Catalog = { foods: FOOD_MAP, dishes }
  const menu = buildDayMenu(new Map([[diet.id, diet]]), [diet], DATE)
  const daniel = computeDayPortions(menu, { userId: 'dani', target: makeTarget(2600, 120, 70, 290), profile: makeProfile('dani') }, catalog, 2)
  const laura = computeDayPortions(menu, { userId: 'laura', target: makeTarget(1700, 100, 50, 170), profile: makeProfile('laura') }, catalog, 2)
  return { catalog, menu, daniel, laura }
}
const entryOf = (menu: MenuEntry[], meal: MenuEntry['meal']) => menu.find((entry) => entry.meal === meal) as MenuEntry

const portion = (foodId: string, grams: number, extra: Partial<MainPortion> = {}): MainPortion => ({
  ingredientId: `i-${foodId}`,
  foodId,
  foodName: foodId,
  role: 'main_protein',
  grams,
  units: null,
  unitName: null,
  ...extra,
})
const dayOf = (userId: string, meal: MenuEntry['meal'], mains: MainPortion[]): DayPortions => ({
  userId,
  meals: { [meal]: { meal, mains, macros: ZERO_MACROS } },
  shake: null,
  planned: ZERO_MACROS,
  target: ZERO_MACROS,
  shortfall: { protein: 0, carbs: 0 },
  shortfallReason: { protein: null, carbs: null },
  shakeSkipped: null,
})

describe('buildCookingCard', () => {
  it('suma las principales de los dos y desglosa por persona', () => {
    const { catalog, menu, daniel, laura } = setup()
    const card = buildCookingCard(entryOf(menu, 'dinner'), [daniel, laura], catalog)
    const salmon = card.lines.find((line) => line.foodId === FOODS.salmon.id)!
    const total = daniel.meals.dinner!.mains[0].grams + laura.meals.dinner!.mains[0].grams
    expect(salmon.total).toEqual({ text: `${total} g`, gramsText: null })
    expect(salmon.perPerson).toEqual([
      { userId: 'dani', quantity: { text: `${daniel.meals.dinner!.mains[0].grams} g`, gramsText: null } },
      { userId: 'laura', quantity: { text: `${laura.meals.dinner!.mains[0].grams} g`, gramsText: null } },
    ])
    expect(card.title).toBe('Salmón con patata')
  })

  it('periférico por ración ×2, por tanda ×1, básico sin cantidad «a gusto»', () => {
    const dish = makeDish('d-m', 'Mixto', [
      main(FOODS.pollo, 'main_protein'),
      ingredient(FOODS.zanahoria, { role: 'peripheral', amount: 1, unitName: 'ud', unitGrams: 80, basis: 'serving' }),
      ingredient(FOODS.yogur, { role: 'peripheral', amount: 100, basis: 'batch' }),
      ingredient(FOODS.aove, { role: 'staple', amount: null }),
      ingredient(FOODS.pavo, { role: 'staple', amount: 20 }),
    ])
    const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('Mixto', [dishItem(dish)])])])
    const { catalog, menu, daniel, laura } = setup(diet, new Map([[dish.id, dish]]))
    const lines = buildCookingCard(entryOf(menu, 'lunch'), [daniel, laura], catalog).lines
    const byName = (name: string) => lines.find((line) => line.name === name)!
    expect(byName('Zanahoria')).toMatchObject({ total: { text: '2 ud', gramsText: '160 g' }, note: null, perPerson: null })
    expect(byName('Yogur natural')).toMatchObject({ total: { text: '100 g', gramsText: null }, note: 'batch' })
    expect(byName('AOVE')).toMatchObject({ total: { text: 'a gusto', gramsText: null }, note: 'to_taste' })
    expect(byName('Pavo')).toMatchObject({ total: { text: '40 g', gramsText: null }, note: null })
  })

  it('las principales en unidades suman unidades', () => {
    const eggs = portion(FOODS.huevo.id, 120, { units: 2, unitName: 'ud' })
    const lessEggs = portion(FOODS.huevo.id, 60, { units: 1, unitName: 'ud' })
    const dish = makeDish('d-h', 'Huevos', [main(FOODS.huevo, 'main_protein')])
    const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('Huevos', [dishItem(dish)])])])
    const { catalog, menu } = setup(diet, new Map([[dish.id, dish]]))
    const card = buildCookingCard(entryOf(menu, 'lunch'), [dayOf('a', 'lunch', [eggs]), dayOf('b', 'lunch', [lessEggs])], catalog)
    expect(card.lines[0]).toMatchObject({ total: { text: '3 ud', gramsText: '180 g' } })
    expect(card.lines[0].perPerson).toEqual([
      { userId: 'a', quantity: { text: '2 ud', gramsText: '120 g' } },
      { userId: 'b', quantity: { text: '1 ud', gramsText: '60 g' } },
    ])
  })

  it('quien no come un alimento aparece con un guion', () => {
    const { catalog, menu } = setup()
    const entry = entryOf(menu, 'dinner')
    const onlyA = dayOf('a', 'dinner', [portion(FOODS.salmon.id, 200)])
    const none = dayOf('b', 'lunch', [])
    const card = buildCookingCard(entry, [onlyA, none], catalog)
    expect(card.lines[0]).toMatchObject({ total: { text: '200 g', gramsText: null } })
    expect(card.lines[0].perPerson?.[1]).toEqual({ userId: 'b', quantity: null })
  })

  it('el reparto de la olla suma 100 con los redondeos (57,5 / 42,5 → 58 / 42)', () => {
    const { catalog, menu } = setup()
    const card = buildCookingCard(
      entryOf(menu, 'dinner'),
      [dayOf('a', 'dinner', [portion(FOODS.salmon.id, 230)]), dayOf('b', 'dinner', [portion(FOODS.salmon.id, 170)])],
      catalog,
    )
    expect(card.potShare).toEqual([
      { userId: 'a', pct: 58 },
      { userId: 'b', pct: 42 },
    ])
  })

  it('con un solo comensal la olla es suya al 100 %', () => {
    const { catalog, menu, daniel } = setup()
    expect(buildCookingCard(entryOf(menu, 'dinner'), [daniel], catalog).potShare).toEqual([{ userId: 'dani', pct: 100 }])
  })

  it('sin peso que repartir, la olla va a partes iguales', () => {
    const { catalog, menu } = setup()
    const card = buildCookingCard(entryOf(menu, 'snack'), [dayOf('a', 'snack', []), dayOf('b', 'snack', [])], catalog)
    expect(card.potShare.map((item) => item.pct)).toEqual([50, 50])
  })

  it('lo fijo por ración y lo de la tanda también pesan en la olla', () => {
    const { catalog, menu, daniel, laura } = setup()
    const card = buildCookingCard(entryOf(menu, 'lunch'), [daniel, laura], catalog)
    expect(card.potShare.reduce((sum, item) => sum + item.pct, 0)).toBe(100)
  })

  it('devuelve los pasos de cada plato y nada si la comida es libre', () => {
    const { catalog, menu, daniel } = setup()
    const card = buildCookingCard(entryOf(menu, 'lunch'), [daniel], catalog)
    expect(card.steps).toEqual([{ dishId: LENTEJAS_CON_POLLO.id, dish: LENTEJAS_CON_POLLO.name, steps: LENTEJAS_CON_POLLO.steps }])
    const free = { ...entryOf(menu, 'lunch'), option: null, isFree: true }
    expect(buildCookingCard(free, [dayOf('x', 'dinner', [])], catalog)).toMatchObject({ title: '', lines: [], steps: [] })
    expect(buildCookingCard(entryOf(menu, 'breakfast'), [daniel], catalog).steps).toEqual([])
  })

  it('sin platos en el catálogo no hay pasos', () => {
    const { menu, daniel } = setup()
    expect(buildCookingCard(entryOf(menu, 'lunch'), [daniel], { foods: FOOD_MAP, dishes: new Map() }).steps).toEqual([])
  })


  it('un alimento principal en dos platos de la comida cuenta la suma de los dos', () => {
    const { catalog, menu } = setup()
    const twice = [portion(FOODS.pollo.id, 100, { ingredientId: 'x' }), portion(FOODS.pollo.id, 80, { ingredientId: 'y' })]
    const card = buildCookingCard(entryOf(menu, 'lunch'), [dayOf('a', 'lunch', twice), dayOf('b', 'lunch', [portion(FOODS.pollo.id, 50)])], catalog)
    expect(card.lines[0]).toMatchObject({ total: { text: '230 g', gramsText: null } })
    expect(card.lines[0].perPerson).toEqual([
      { userId: 'a', quantity: { text: '180 g', gramsText: null } },
      { userId: 'b', quantity: { text: '50 g', gramsText: null } },
    ])
    const eggs = [portion(FOODS.huevo.id, 120, { ingredientId: 'x', units: 2, unitName: 'ud' }), portion(FOODS.huevo.id, 60, { ingredientId: 'y', units: 1, unitName: 'ud' })]
    expect(buildCookingCard(entryOf(menu, 'lunch'), [dayOf('a', 'lunch', eggs)], catalog).lines[0].total).toEqual({ text: '3 ud', gramsText: '180 g' })
  })

  it('funde las líneas fijas del mismo alimento y da claves únicas', () => {
    const peripheral = (food: typeof FOODS.zanahoria, extra = {}) =>
      ingredient(food, { role: 'peripheral', amount: 1, unitName: 'ud', unitGrams: 80, basis: 'serving', ...extra })
    const d1 = makeDish('d1', 'Uno', [
      main(FOODS.pavo, 'main_protein'),
      ingredient(FOODS.pavo, { id: 'i-pavo-staple', role: 'staple', amount: 20 }),
      peripheral(FOODS.zanahoria),
      ingredient(FOODS.yogur, { role: 'peripheral', amount: 100, basis: 'batch' }),
      ingredient(FOODS.aove, { role: 'staple', amount: null }),
    ])
    const d2 = makeDish('d2', 'Dos', [
      peripheral(FOODS.zanahoria, { id: 'i-z2' }),
      ingredient(FOODS.yogur, { id: 'i-y2', role: 'peripheral', amount: 100, basis: 'batch' }),
      ingredient(FOODS.aove, { id: 'i-a2', role: 'staple', amount: null }),
    ])
    const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('Mixto', [dishItem(d1), dishItem(d2)])])])
    const { catalog, menu, daniel, laura } = setup(diet, new Map([d1, d2].map((dish) => [dish.id, dish])))
    const lines = buildCookingCard(entryOf(menu, 'lunch'), [daniel, laura], catalog).lines
    const named = (name: string) => lines.filter((line) => line.name === name)
    expect(named('Zanahoria')).toHaveLength(1)
    expect(named('Zanahoria')[0].total).toEqual({ text: '4 ud', gramsText: '320 g' })
    expect(named('Yogur natural')[0]).toMatchObject({ total: { text: '200 g', gramsText: null }, note: 'batch' })
    expect(named('AOVE')).toHaveLength(1)
    expect(named('Pavo')).toHaveLength(2)
    expect(new Set(lines.map((line) => line.key)).size).toBe(lines.length)
  })

  it('la olla no cuenta los alimentos sueltos de la opción', () => {
    const dish = makeDish('d-s', 'Solo', [main(FOODS.pollo, 'main_protein'), ZANAHORIA_SERVING])
    const shares = (items: ReturnType<typeof dishItem>[]) => {
      const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('Mixto', items)])])
      const { catalog, menu } = setup(diet, new Map([[dish.id, dish]]))
      const people = [dayOf('a', 'lunch', [portion(FOODS.pollo.id, 100)]), dayOf('b', 'lunch', [portion(FOODS.pollo.id, 300)])]
      return buildCookingCard(entryOf(menu, 'lunch'), people, catalog).potShare
    }
    const loose = foodItem(FOODS.pan, 10, { name: 'tostada', grams: 30 })
    expect(shares([dishItem(dish), loose])).toEqual(shares([dishItem(dish)]))
  })

  it('un periférico en puñados enseña solo puñados, con los gramos ocultos; sin gramos definidos, sin equivalencia', () => {
    const dish = makeDish('d-q', 'Con queso', [
      main(FOODS.pollo, 'main_protein'),
      ingredient(FOODS.yogur, { id: 'i-queso', role: 'peripheral', amount: 1.5, unitName: 'puñado', unitGrams: 30, basis: 'serving' }),
      ingredient(FOODS.pavo, { id: 'i-sin-gramos', role: 'peripheral', amount: 2, unitName: 'puñado', unitGrams: null, basis: 'serving' }),
    ])
    const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('Con queso', [dishItem(dish)])])])
    const { catalog, menu, daniel, laura } = setup(diet, new Map([[dish.id, dish]]))
    const lines = buildCookingCard(entryOf(menu, 'lunch'), [daniel, laura], catalog).lines
    // Por ración 1½ puñados (45 g ocultos); para los dos, el doble de ambas cifras.
    expect(lines.find((line) => line.name === 'Yogur natural')?.total).toEqual({ text: '3 puñados', gramsText: '90 g' })
    expect(lines.find((line) => line.name === 'Pavo')?.total).toEqual({ text: '4 puñados', gramsText: null })
  })

  it('un periférico de tanda en unidades enseña los gramos de la tanda, sin multiplicar por comensales', () => {
    const dish = makeDish('d-t', 'Tanda', [
      main(FOODS.pollo, 'main_protein'),
      ingredient(FOODS.zanahoria, { role: 'peripheral', amount: 2, unitName: 'ud', unitGrams: 80, basis: 'batch' }),
    ])
    const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('Tanda', [dishItem(dish)])])])
    const { catalog, menu, daniel, laura } = setup(diet, new Map([[dish.id, dish]]))
    const lines = buildCookingCard(entryOf(menu, 'lunch'), [daniel, laura], catalog).lines
    expect(lines.find((line) => line.name === 'Zanahoria')).toMatchObject({ total: { text: '2 ud', gramsText: '160 g' }, note: 'batch' })
  })

  it('un elemento de la opción que es un alimento fijo cuenta ×comensales', () => {
    const diet = makeDiet('dx', '2026-10-26', [slot('breakfast', [option('Tostadas', [foodItem(FOODS.pan, 2, { name: 'tostada', grams: 30 })])])])
    const { catalog, menu, daniel, laura } = setup(diet)
    expect(buildCookingCard(entryOf(menu, 'breakfast'), [daniel, laura], catalog).lines[0].total).toEqual({ text: '4 tostadas', gramsText: '120 g' })
  })
})

describe('potGrams', () => {
  it('reparte el peso de la olla y suma el total', () => {
    const share = [
      { userId: 'a', pct: 58 },
      { userId: 'b', pct: 42 },
    ]
    const grams = potGrams(1850, share)
    expect(grams).toEqual([
      { userId: 'a', grams: 1073 },
      { userId: 'b', grams: 777 },
    ])
    expect(grams.reduce((sum, item) => sum + item.grams, 0)).toBe(1850)
  })

  it('con pesos con decimales y tres personas sigue sumando el total', () => {
    const grams = potGrams(1001.4, [
      { userId: 'a', pct: 33 },
      { userId: 'b', pct: 33 },
      { userId: 'c', pct: 34 },
    ])
    expect(grams.reduce((sum, item) => sum + item.grams, 0)).toBe(1001)
  })
})

import { describe, expect, it } from 'vitest'
import { DAY, dayData } from '@/test/dayData'
import { DISHES, FOOD_MAP, FOODS, foodItem, makeDiet, makeProfile, makeTarget, slot } from '@/test/dayFixtures'
import { buildDayMenu } from './dayMenu'
import { computeDayPortions, fixedLines } from './dayPortions'
import { buildDayView } from './dayView'
import {
  NO_DRINK,
  drinkItems,
  eatenItems,
  findOption,
  findOwnRow,
  itemGroups,
  resolveOption,
  resolveSlot,
  type RawItem,
  type RawOption,
} from './dietOptions'
import type { BreakfastDrink } from './diets'
import { resolveWeek } from './planResolve'
import { computeNeeds } from './shoppingNeeds'

const raw = (id: string, altGroup: number | null = null, selected = true): RawItem => ({
  id,
  dishId: null,
  foodId: `f-${id}`,
  name: id,
  amount: 10,
  unitName: null,
  unitGrams: null,
  altGroup,
  selected,
})
const rawOption = (id: string, selected = true, items: RawItem[] = []): RawOption => ({
  id,
  name: id,
  description: null,
  selected,
  own: false,
  items,
})
const rawSlot = (options: RawOption[], meal: 'breakfast' | 'snack' = 'breakfast') => ({
  id: 's',
  meal,
  week: null,
  weekday: null,
  isFree: false,
  options,
})

const DRINK: BreakfastDrink = {
  coffeeFoodId: FOODS.aove.id,
  coffeeName: 'Café',
  milkFoodId: FOODS.yogur.id,
  milkName: 'Leche',
  milkGrams: 150,
  chosen: true,
}

describe('resolveSlot', () => {
  it('options son las marcadas y allOptions, todas', () => {
    const resolved = resolveSlot(rawSlot([rawOption('a'), rawOption('b', false), rawOption('c')]), NO_DRINK)
    expect(resolved.options.map((item) => item.id)).toEqual(['a', 'c'])
    expect(resolved.allOptions.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })

  it('sin ninguna marcada salen todas', () => {
    const resolved = resolveSlot(rawSlot([rawOption('a', false), rawOption('b', false)]), NO_DRINK)
    expect(resolved.options).toEqual(resolved.allOptions)
    expect(resolved.options).toHaveLength(2)
  })
})

describe('los «o» de un elemento', () => {
  const items = [raw('integral', 1), raw('centeno', 1, false), raw('tomate')]

  it('se come el elegido, en su posición', () => {
    expect(eatenItems(items).map((item) => item.id)).toEqual(['integral', 'tomate'])
    expect(eatenItems(items)[0]).not.toHaveProperty('altGroup')
  })

  it('un grupo sin elegido usa el primero', () => {
    const none = [raw('tomate'), raw('integral', 1, false), raw('centeno', 1, false)]
    expect(eatenItems(none).map((item) => item.id)).toEqual(['tomate', 'integral'])
  })

  it('itemGroups da las alternativas y la elegida de cada grupo', () => {
    const groups = itemGroups([...items, raw('desnatada', 2, false), raw('avena', 2)])
    expect(groups.map((group) => [group.group, group.alternatives.length, group.selectedId])).toEqual([
      [1, 2, 'integral'],
      [2, 2, 'avena'],
    ])
  })
})

describe('café con leche', () => {
  it('café sin cantidad y leche en gramos', () => {
    const [coffee, milk] = drinkItems('o1', DRINK)
    expect(coffee).toMatchObject({ id: 'drink-coffee:o1', foodId: FOODS.aove.id, amount: null })
    expect(milk).toMatchObject({ id: 'drink-milk:o1', foodId: FOODS.yogur.id, amount: 150, unitGrams: null })
  })

  it('sin leche solo el café; sin nada, vacío', () => {
    expect(drinkItems('o1', { ...DRINK, milkFoodId: null }).map((item) => item.id)).toEqual(['drink-coffee:o1'])
    expect(drinkItems('o1', NO_DRINK)).toEqual([])
  })

  it('sin nombre cargado usa uno genérico', () => {
    const names = drinkItems('o1', { ...DRINK, coffeeName: null, milkName: null }).map((item) => item.name)
    expect(names).toEqual(['Café', 'Leche'])
  })

  it('solo va en el desayuno, al final de la opción', () => {
    const option = rawOption('o1', true, [raw('pan')])
    expect(resolveOption(option, 'snack', DRINK).items.map((item) => item.id)).toEqual(['pan'])
    expect(resolveOption(option, 'breakfast', DRINK).items.map((item) => item.id)).toEqual([
      'pan',
      'drink-coffee:o1',
      'drink-milk:o1',
    ])
  })
})

describe('la bebida no se repite en el desayuno', () => {
  const own = (id: string, foodId: string, name: string, over: Partial<RawItem> = {}): RawItem => ({
    ...raw(id),
    foodId,
    name,
    ...over,
  })
  const coffee = own('cafe', FOODS.aove.id, 'Café', { amount: null })
  const milk = own('leche', FOODS.yogur.id, 'Leche', { amount: 100 })
  const ids = (items: RawItem[], drink = DRINK) =>
    resolveOption(rawOption('o1', true, items), 'breakfast', drink).items.map((item) => item.id)

  it('sin nada de esto, añade café y leche', () => {
    expect(ids([raw('pan')])).toEqual(['pan', 'drink-coffee:o1', 'drink-milk:o1'])
  })

  it('con café y sin leche, añade solo la leche', () => {
    expect(ids([coffee])).toEqual(['cafe', 'drink-milk:o1'])
  })

  it('con café y leche, no añade nada', () => {
    expect(ids([coffee, milk])).toEqual(['cafe', 'leche'])
  })

  it('con leche y sin café, añade los dos', () => {
    expect(ids([milk])).toEqual(['leche', 'drink-coffee:o1', 'drink-milk:o1'])
  })

  it('reconoce el café y la leche por el nombre aunque sean otro alimento', () => {
    const items = [own('cafe', 'otro-cafe', ' cafe '), own('leche', 'otra-leche', 'LECHE')]
    expect(ids(items)).toEqual(['cafe', 'leche'])
  })

  it('un café dentro de un «o» no elegido no cuenta', () => {
    const items = [own('te', 'f-te', 'Té', { altGroup: 1 }), { ...coffee, altGroup: 1, selected: false }]
    expect(ids(items)).toEqual(['te', 'drink-coffee:o1', 'drink-milk:o1'])
  })

  it('no mira dentro de los platos', () => {
    const dish = own('plato', FOODS.aove.id, 'Café', { dishId: 'p1', foodId: null })
    expect(ids([dish])).toEqual(['plato', 'drink-coffee:o1', 'drink-milk:o1'])
  })

  it('con café y leche propios, la leche no cuenta dos veces', () => {
    const option = resolveOption(rawOption('o-propio', true, [coffee, milk]), 'breakfast', DRINK)
    const diet = makeDiet('d1', '2026-10-26', [slot('breakfast', [option])])
    const menu = buildDayMenu(new Map([[diet.id, diet]]), [diet], DAY)
    const person = { userId: 'u1', target: makeTarget(2600, 120, 70, 290), profile: makeProfile('u1') }
    const portions = computeDayPortions(menu, person, { foods: FOOD_MAP, dishes: DISHES }, 2)
    expect(portions.meals.breakfast?.macros.kcal).toBeCloseTo(FOODS.yogur.kcal, 0)
    const data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })
    const days = [{ date: '2026-11-02', view: buildDayView(data, '2026-11-02') }]
    const { needs } = computeNeeds({ days, batches: [], prepared: new Map(), today: '2026-11-01' })
    expect(needs.get(FOODS.yogur.id)?.grams).toBe(200)
  })
})

// La resolución llega sola al resto de la app: porciones, compra y plan.
describe('integración', () => {
  const option = resolveOption(rawOption('o-desayuno'), 'breakfast', DRINK)
  const diet = makeDiet('d1', '2026-10-26', [slot('breakfast', [option])])

  it('la leche es un fijo por persona y cuenta kcal; el café, no', () => {
    const menu = buildDayMenu(new Map([[diet.id, diet]]), [diet], DAY)
    const lines = fixedLines(menu[0], { foods: FOOD_MAP, dishes: DISHES })
    expect(lines.find((line) => line.foodId === FOODS.yogur.id)).toMatchObject({ grams: 150, basis: 'serving' })
    const person = { userId: 'u1', target: makeTarget(2600, 120, 70, 290), profile: makeProfile('u1') }
    const portions = computeDayPortions(menu, person, { foods: FOOD_MAP, dishes: DISHES }, 2)
    expect(portions.meals.breakfast?.macros.kcal).toBeCloseTo(FOODS.yogur.kcal * 1.5, 0)
  })

  it('la compra suma la leche de cada desayuno de cada persona', () => {
    const data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = `2026-11-0${index + 2}`
      return { date, view: buildDayView(data, date) }
    })
    const { needs } = computeNeeds({ days, batches: [], prepared: new Map(), today: '2026-11-01' })
    expect(needs.get(FOODS.yogur.id)?.grams).toBe(2100)
  })

  it('una elección guardada de una opción desmarcada cae en la del turno', () => {
    const resolved = resolveSlot(
      rawSlot([rawOption('a', false), rawOption('b', true, [raw('x')]), rawOption('c')]),
      NO_DRINK,
    )
    const marked = makeDiet('d2', '2026-10-26', [{ ...resolved, id: 's2' }])
    const days = resolveWeek('2026-11-02', [marked], {
      personChoices: [], choices: [{ date: '2026-11-02', meal: 'breakfast', optionId: 'a' }],
      away: [],
      batches: [],
    })
    expect(days[0].meals[0]).toMatchObject({ option: { id: 'c' }, isDefault: true })
  })

  it('un alimento fijo de la opción convive con el café con leche', () => {
    const withBread = resolveOption(
      rawOption('o2', true, [{ ...foodItem(FOODS.pan, 60), altGroup: null, selected: true }]),
      'breakfast',
      DRINK,
    )
    expect(withBread.items).toHaveLength(3)
  })
})

describe('propia idéntica a una de la dieta', () => {
  const diet = (selected = true): RawOption => ({ ...rawOption('diet', selected, [raw('a'), raw('b')]), name: 'Pollo al horno' })
  const own = (selected = true, items = [raw('b'), raw('a')]): RawOption => ({
    ...rawOption('mine', selected, items),
    name: ' pollo  al HORNO ',
    own: true,
    ownOptionId: 'house-1',
  })

  it('solo sale la de la dieta, y la elección o la propia siguen llevando a ella', () => {
    const slot = resolveSlot(rawSlot([diet(), own()]), NO_DRINK)
    expect(slot.options.map((option) => option.id)).toEqual(['diet'])
    expect(slot.allOptions.map((option) => option.id)).toEqual(['diet'])
    expect(findOption(slot.options, 'mine')?.id).toBe('diet')
    expect(findOwnRow(slot.allOptions, 'house-1')?.id).toBe('diet')
  })

  it('si la marcada era solo la propia, sale la de la dieta detrás de las demás', () => {
    const slot = resolveSlot(rawSlot([diet(false), rawOption('other'), own()]), NO_DRINK)
    expect(slot.options.map((option) => option.id)).toEqual(['other', 'diet'])
  })

  it('con otra cantidad salen las dos', () => {
    const slot = resolveSlot(rawSlot([diet(), own(true, [raw('a'), { ...raw('b'), amount: 20 }])]), NO_DRINK)
    expect(slot.options.map((option) => option.id)).toEqual(['diet', 'mine'])
  })
})

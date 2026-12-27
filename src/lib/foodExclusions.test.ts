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
  makeDish,
  option,
  standardDiet,
} from '@/test/dayFixtures'
import { buildDayMenu, type MenuEntry } from './dayMenu'
import { fixedLines, type Catalog } from './dayPortions'
import { dishOf, entryChanges, exclusionMap, personalEntry, potExclusions, type PersonExclusions } from './foodExclusions'

const CATALOG: Catalog = { foods: FOOD_MAP, dishes: DISHES }
const excl = (own: Array<[string, string | null]>, pot: PersonExclusions['pot'] = new Map()): PersonExclusions => ({
  own: new Map(own),
  pot,
})
const diet = standardDiet()
const menu = buildDayMenu(new Map([[diet.id, diet]]), [diet], '2026-11-03')
const entryOf = (meal: string) => menu.find((item) => item.meal === meal) as MenuEntry
const lunch = () => entryOf('lunch')
const lunchDish = (entry: MenuEntry) => dishOf(entry, CATALOG, LENTEJAS_CON_POLLO.id)!

describe('exclusionMap', () => {
  it('solo las de esa persona', () => {
    const list = [
      { userId: 'a', foodId: 'f1', substituteFoodId: null },
      { userId: 'b', foodId: 'f2', substituteFoodId: 'f3' },
    ]
    expect([...exclusionMap(list, 'b')]).toEqual([['f2', 'f3']])
  })
})

describe('personalEntry: principal de un plato', () => {
  it('el sustituto ocupa su sitio con el mismo id y sin el rango ni la unidad del original', () => {
    const entry = personalEntry(lunch(), excl([[FOODS.pollo.id, FOODS.pavo.id]]), CATALOG)
    const found = lunchDish(entry).ingredients.find((item) => item.foodId === FOODS.pavo.id)!
    expect(found).toMatchObject({ id: `i-${FOODS.pollo.id}`, role: 'main_protein', minAmount: null, maxAmount: null, replaces: FOODS.pollo.name })
    expect(lunchDish(entry).id).toBe(LENTEJAS_CON_POLLO.id)
  })

  it('sin sustituto se quita y las demás principales del mismo papel recuperan el 100 %', () => {
    const dish = makeDish('d-mix', 'Revuelto', [
      main(FOODS.huevo, 'main_protein', { share: 40 }),
      main(FOODS.gambas, 'main_protein', { share: 60 }),
    ])
    const catalog: Catalog = { foods: FOOD_MAP, dishes: new Map([[dish.id, dish]]) }
    const entry = { ...lunch(), option: option('r', [dishItem(dish)]) }
    const out = dishOf(personalEntry(entry, excl([[FOODS.gambas.id, null]]), catalog), catalog, dish.id)!
    expect(out.ingredients.map((item) => [item.foodId, item.share])).toEqual([[FOODS.huevo.id, 100]])
  })
})

describe('personalEntry: resto de ingredientes', () => {
  it('el periférico pasa al sustituto con los mismos gramos y sin unidad casera', () => {
    const entry = personalEntry(lunch(), excl([[FOODS.zanahoria.id, FOODS.patata.id]]), CATALOG)
    const line = fixedLines(entry, CATALOG).find((item) => item.foodId === FOODS.patata.id)!
    expect(line).toMatchObject({ amount: 80, unitName: null, unitGrams: null, grams: 80, replaces: FOODS.zanahoria.name })
  })

  it('sin sustituto se quita', () => {
    const entry = personalEntry(lunch(), excl([[FOODS.zanahoria.id, null]]), CATALOG)
    expect(fixedLines(entry, CATALOG).map((item) => item.foodId)).toEqual([FOODS.aove.id])
  })

  it('un suelto sin papel cambia de alimento con los mismos gramos', () => {
    const entry = personalEntry(entryOf('breakfast'), excl([[FOODS.pan.id, FOODS.arroz.id]]), CATALOG)
    const line = fixedLines(entry, CATALOG).find((item) => item.foodId === FOODS.arroz.id)!
    expect(line).toMatchObject({ grams: 60, unitName: null, replaces: FOODS.pan.name })
  })

  it('no toca lo de la olla si no lo excluyen todos sus comensales', () => {
    const dish = makeDish('d-olla', 'Guiso', [ingredient(FOODS.zanahoria, { amount: 200, basis: 'batch' })])
    const catalog: Catalog = { foods: FOOD_MAP, dishes: new Map([[dish.id, dish]]) }
    const entry = { ...lunch(), option: option('g', [dishItem(dish)]) }
    const mine = personalEntry(entry, excl([[FOODS.zanahoria.id, null]]), catalog)
    expect(dishOf(mine, catalog, dish.id)!.ingredients).toHaveLength(1)
    const all = personalEntry(entry, excl([[FOODS.zanahoria.id, null]], new Map([[dish.id, new Map([[FOODS.zanahoria.id, null]])]])), catalog)
    expect(dishOf(all, catalog, dish.id)!.ingredients).toHaveLength(0)
  })

  it('es idempotente y se puede pasar de una persona a otra', () => {
    const ana = personalEntry(lunch(), excl([[FOODS.pollo.id, FOODS.pavo.id]]), CATALOG)
    expect(personalEntry(ana, excl([[FOODS.pollo.id, FOODS.pavo.id]]), CATALOG)).toEqual(ana)
    const dani = personalEntry(ana, excl([]), CATALOG)
    expect(dishOf(dani, CATALOG, LENTEJAS_CON_POLLO.id)).toBe(LENTEJAS_CON_POLLO)
    expect(dani.option!.items).toEqual(lunch().option!.items)
  })

  it('un sustituto que no existe o que tampoco come equivale a no tener sustituto', () => {
    const entry = personalEntry(lunch(), excl([[FOODS.zanahoria.id, 'no-existe']]), CATALOG)
    expect(fixedLines(entry, CATALOG).map((item) => item.foodId)).toEqual([FOODS.aove.id])
  })
})

describe('entryChanges', () => {
  it('dice lo quitado y lo cambiado', () => {
    const entry = personalEntry(lunch(), excl([[FOODS.pollo.id, FOODS.pavo.id], [FOODS.zanahoria.id, null]]), CATALOG)
    expect(entryChanges(entry, CATALOG)).toEqual({
      removed: [FOODS.zanahoria.name],
      replaced: [{ from: FOODS.pollo.name, to: FOODS.pavo.name }],
    })
    expect(entryChanges(lunch(), CATALOG)).toEqual({ removed: [], replaced: [] })
  })

  it('también en los alimentos sueltos', () => {
    const entry = { ...entryOf('breakfast'), option: option('s', [foodItem(FOODS.yogur, 125)]) }
    const mine = personalEntry(entry, excl([[FOODS.yogur.id, null]]), CATALOG)
    expect(mine.option!.items).toEqual([])
    expect(entryChanges(mine, CATALOG)).toEqual({ removed: [FOODS.yogur.name], replaced: [] })
  })
})

describe('potExclusions', () => {
  const maps = new Map([
    ['a', new Map([['z', 'p'], ['x', null]])],
    ['b', new Map<string, string | null>([['z', null]])],
  ])
  it('solo lo que excluyen todos, con el sustituto del primero que ponga uno', () => {
    expect([...potExclusions(['a', 'b'], maps)]).toEqual([['z', 'p']])
    expect([...potExclusions(['a'], maps)]).toEqual([['z', 'p'], ['x', null]])
    expect([...potExclusions(['a', 'c'], maps)]).toEqual([])
    expect([...potExclusions([], maps)]).toEqual([])
  })
})

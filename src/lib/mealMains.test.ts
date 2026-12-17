import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { consumptionProposal } from '@/lib/mealConsumption'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, LENTEJAS_CON_POLLO } from '@/test/dayFixtures'
import type { Food } from '@/lib/foods'
import { changedGrams, fieldMaximum, mainFields, mainLineText, proposedText, unitWord, writtenGrams, type MainField } from './mealMains'

const field = (extra: Partial<MainField> = {}): MainField => ({
  ingredientId: 'i1',
  foodId: 'f1',
  name: 'Pollo',
  grams: 180,
  unit: null,
  lineKey: 'k',
  kcalOnly: null,
  ...extra,
})
const burger = field({ ingredientId: 'i2', grams: 100, unit: { name: 'hamburguesa', grams: 100 } })

// El pollo en hamburguesas de 5 g: cualquier ración propuesta (múltiplo de 5) son unidades enteras.
const inUnits: Food = { ...FOODS.pollo, units: [{ id: 'u-h', name: 'hamburguesa', grams: 5 }], portionUnitId: 'u-h' }

function fields(extra: Parameters<typeof dayData>[0] = {}, batch = false, eaters = ['u1']) {
  const view = buildDayView(dayData(extra), DAY)
  const context = batch
    ? { id: 'b1', dishId: LENTEJAS_CON_POLLO.id, cookOn: DAY, meals: [{ date: DAY, meal: 'lunch' as const }, { date: '2026-11-04', meal: 'lunch' as const }], away: [] }
    : null
  const { lines } = consumptionProposal({ meal: 'lunch', view, eaters, stock: view.stock, batch: context, date: DAY, started: false })
  const portion = view.people[0].portions?.meals.lunch
  return {
    lines,
    portion,
    fields: mainFields({ portion, userId: 'u1', lines, catalog: view.catalog, batchDishId: context?.dishId ?? null }),
  }
}

describe('mainFields', () => {
  it('da un campo por principal, con lo propuesto y su línea de stock', () => {
    const { fields: result, portion, lines } = fields()
    expect(result.map((item) => item.name)).toEqual(portion!.mains.map((main) => main.foodName))
    const pollo = result.find((item) => item.foodId === FOODS.pollo.id)!
    expect(pollo.unit).toBeNull()
    expect(pollo.kcalOnly).toBeNull()
    expect(lines.find((line) => line.key === pollo.lineKey)).toMatchObject({ owner: 'u1', quantity: pollo.grams })
  })

  it('con unidades enteras de la unidad de ración, el campo va en unidades', () => {
    const foods = Object.values({ ...FOODS, pollo: inUnits })
    const pollo = fields({ foods }).fields.find((item) => item.foodId === FOODS.pollo.id)!
    expect(pollo.unit).toEqual({ name: 'hamburguesa', grams: 5 })
    expect(proposedText(pollo)).toBe(String(pollo.grams / 5))
  })

  it('si lo propuesto no son unidades justas, el campo va en gramos', () => {
    const { portion } = fields()
    const grams = portion!.mains.find((main) => main.foodId === FOODS.pollo.id)!.grams
    // Una unidad a 0,4 % de lo propuesto: escribir «1» cambiaría los gramos.
    const unit = { id: 'u-b', name: 'bandeja', grams: grams * 0.996 }
    const foods = Object.values({ ...FOODS, pollo: { ...FOODS.pollo, units: [unit], purchaseUnitId: unit.id } })
    const pollo = fields({ foods }).fields.find((item) => item.foodId === FOODS.pollo.id)!
    expect(pollo.unit).toBeNull()
  })

  it('con la tanda no hay línea suya: solo cuenta en los macros', () => {
    expect(fields({}, true).fields.map((item) => [item.lineKey, item.kcalOnly])).toEqual([
      [null, 'batch'],
      [null, 'batch'],
    ])
  })

  it('con una ración ya preparada, lo mismo', () => {
    const stock = [
      { id: 's9', foodId: null, dishId: LENTEJAS_CON_POLLO.id, location: 'fridge' as const, openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity: 3 },
    ]
    expect(fields({ stock }).fields.every((item) => item.lineKey === null && item.kcalOnly === 'prepared')).toBe(true)
  })

  it('lo «a ojo» tampoco sale del stock', () => {
    const foods = Object.values({ ...FOODS, pollo: { ...FOODS.pollo, stockMode: 'by_pack' as const } })
    const pollo = fields({ foods }).fields.find((item) => item.foodId === FOODS.pollo.id)!
    expect(pollo).toMatchObject({ lineKey: null, kcalOnly: 'byEye' })
  })

  it('sin objetivo no hay campos', () => {
    expect(fields({ profiles: [], measurements: [] }).fields).toEqual([])
  })
})

describe('writtenGrams', () => {
  it('sin escribir es lo propuesto; en unidades multiplica por su peso', () => {
    expect(writtenGrams(field(), undefined)).toBe(180)
    expect(writtenGrams(field(), '200,5')).toBe(200.5)
    expect(writtenGrams(burger, '2')).toBe(200)
    expect(writtenGrams(burger, '1,5')).toBe(150)
    expect(writtenGrams(field(), '0')).toBe(0)
  })

  it('no vale vacío, negativo, texto ni más del máximo', () => {
    for (const text of ['', '-1', 'abc', '100001']) expect(writtenGrams(field(), text)).toBeNull()
    expect(writtenGrams(burger, String(fieldMaximum(burger) + 1))).toBeNull()
  })

  it('la unidad concuerda con la cifra', () => {
    expect(unitWord(burger, 1)).toBe('hamburguesa')
    expect(unitWord(burger, 2)).toBe('hamburguesas')
    expect(unitWord(field(), 2)).toBe('g')
  })
})

describe('changedGrams y mainLineText', () => {
  const two = [field(), field({ ingredientId: 'i2', grams: 40 })]
  const typed = (texts: Record<string, string>) => (item: MainField) => texts[item.ingredientId]

  it('solo cuenta lo corregido y bien escrito', () => {
    expect(changedGrams(two, typed({ i1: '200', i2: '40' }))).toEqual(new Map([['i1', 200]]))
    expect(changedGrams(two, typed({ i1: 'abc' })).size).toBe(0)
  })

  it('la línea suma sus principales, también las que no se han tocado', () => {
    expect(mainLineText(two, 'k', typed({ i1: '200' }))).toBe(240)
    expect(mainLineText(two, 'k', typed({ i1: '1000' }))).toBe(1040)
  })

  it('sin cambios no dice nada; mal escrita queda vacía; otra línea no se toca', () => {
    expect(mainLineText(two, 'k', typed({}))).toBeUndefined()
    expect(mainLineText(two, 'k', typed({ i1: '180' }))).toBeUndefined()
    expect(mainLineText(two, 'k', typed({ i1: '' }))).toBeNull()
    expect(mainLineText(two, 'otra', typed({ i1: '200' }))).toBeUndefined()
  })
})

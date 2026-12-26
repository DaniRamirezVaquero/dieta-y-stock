// Issue 244, de punta a punta: lo que una persona no come en cantidades, compra, confirmación, avisos y ficha.
import { describe, expect, it } from 'vitest'
import { DAY, dayData } from '@/test/dayData'
import { dishItem, FOODS, ingredient, LENTEJAS_CON_POLLO, main, makeDiet, makeDish, option, slot, standardDiet } from '@/test/dayFixtures'
import { cutLines } from './compensationLines'
import { buildCookingCard } from './cookingCard'
import { fitNow } from './fitNow'
import { dishServing } from './mealOther'
import { foodsOfMeal } from './stockView'
import { exclusionPreview, exclusionUse, mealChanges } from './foodExclusionsView'
import { buildDayView, mealGroups, personEntry } from './dayView'
import { consumptionProposal } from './mealConsumption'
import { mealNeedsFor } from './mealNeeds'
import { computeNeeds } from './shoppingNeeds'
import type { DayData } from './today'
import type { FoodExclusion } from './foodExclusions'

const excluding = (foodId: string, substituteFoodId: string | null, userId = 'u2'): FoodExclusion => ({ userId, foodId, substituteFoodId })
const view = (exclusions: FoodExclusion[] = [], extra: Partial<DayData> = {}) => buildDayView(dayData({ exclusions, ...extra }), DAY)
const needsOf = (day: ReturnType<typeof view>) =>
  computeNeeds({ days: [{ date: DAY, view: day }], batches: day.batches, prepared: new Map(), today: DAY }).needs
const lunchMains = (day: ReturnType<typeof view>, userId: string) =>
  day.people.find((person) => person.member.userId === userId)!.portions!.meals.lunch!.mains

describe('cantidades', () => {
  it('solo cambia el plato de quien no lo come', () => {
    const plain = view()
    const day = view([excluding(FOODS.pollo.id, FOODS.pavo.id)])
    expect(lunchMains(day, 'u1')).toEqual(lunchMains(plain, 'u1'))
    const pavo = lunchMains(day, 'u2').find((item) => item.foodId === FOODS.pavo.id)!
    expect(pavo).toMatchObject({ replaces: FOODS.pollo.name, ingredientId: `i-${FOODS.pollo.id}` })
    expect(pavo.grams).toBeGreaterThan(0)
    expect(lunchMains(day, 'u2').some((item) => item.foodId === FOODS.pollo.id)).toBe(false)
  })
})

describe('compra', () => {
  it('no pide su parte y pide la del sustituto, diciendo para quién', () => {
    const plain = needsOf(view())
    const day = view([excluding(FOODS.zanahoria.id, FOODS.patata.id)])
    const needs = needsOf(day)
    expect(needs.get(FOODS.zanahoria.id)!.grams).toBe(plain.get(FOODS.zanahoria.id)!.grams - 80)
    const use = needs.get(FOODS.patata.id)!.uses.find((item) => item.replaces !== undefined)!
    expect(use).toMatchObject({ grams: 80, replaces: FOODS.zanahoria.name, userId: 'u2', meal: 'lunch' })
  })

  it('si nadie lo come, no sale', () => {
    const both = [excluding(FOODS.zanahoria.id, null, 'u1'), excluding(FOODS.zanahoria.id, null)]
    expect(needsOf(view(both)).has(FOODS.zanahoria.id)).toBe(false)
  })
})

describe('confirmación', () => {
  it('propone descontar de cada persona lo suyo', () => {
    const day = view([excluding(FOODS.zanahoria.id, FOODS.patata.id)])
    const { lines } = consumptionProposal({ meal: 'lunch', view: day, eaters: ['u1', 'u2'], stock: [], batch: null, date: DAY, started: false })
    const of = (foodId: string) => lines.filter((line) => 'foodId' in line.target && line.target.foodId === foodId)
    expect(of(FOODS.zanahoria.id).map((line) => [line.owner, line.quantity])).toEqual([['u1', 80]])
    expect(of(FOODS.patata.id)).toMatchObject([{ owner: 'u2', quantity: 80, replaces: FOODS.zanahoria.name }])
  })
})

describe('avisos del servidor', () => {
  it('la comida lleva lo que comen entre todos', () => {
    const data = dayData({ exclusions: [excluding(FOODS.pollo.id, FOODS.pavo.id, 'u1'), excluding(FOODS.pollo.id, null)] })
    const needs = mealNeedsFor({
      dates: [DAY],
      dietsById: data.dietsById,
      diets: data.diets,
      plan: data.plan,
      catalog: { foods: new Map(data.foods.map((food) => [food.id, food])), dishes: new Map(data.dishes.map((dish) => [dish.id, dish])) },
      memberIds: ['u1', 'u2'],
      members: data.members,
      exclusions: data.exclusions,
    })
    const lunch = needs.find((item) => item.meal === 'lunch')!
    expect(lunch.foodIds).toContain(FOODS.pavo.id)
    expect(lunch.foodIds).not.toContain(FOODS.pollo.id)
  })
})

describe('ficha de cocina', () => {
  it('calcula cada línea persona a persona', () => {
    const day = view([excluding(FOODS.zanahoria.id, FOODS.patata.id)])
    const [group] = mealGroups(day, 'lunch')
    const card = buildCookingCard(
      group.entry,
      group.people.map((person) => person.portions!),
      day.catalog,
      group.people.map((person) => personEntry(group.entry, person, day.catalog)),
    )
    const carrot = card.lines.find((line) => line.foodId === FOODS.zanahoria.id)!
    expect(carrot.perPerson!.map((item) => item.quantity?.text ?? null)).toEqual([expect.any(String), null])
    expect(card.lines.find((line) => line.foodId === FOODS.patata.id)).toMatchObject({ replaces: FOODS.zanahoria.name })
  })

  it('lo de la olla solo cambia si nadie de la olla lo come', () => {
    const dish = makeDish('d-olla', 'Guiso', [
      main(FOODS.pollo, 'main_protein'),
      ingredient(FOODS.zanahoria, { amount: 300, basis: 'batch', countsKcal: true }),
    ])
    const diet = makeDiet('d1', '2026-10-26', [slot('lunch', [option('Guiso', [dishItem(dish)])])])
    const extra = { diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [dish, LENTEJAS_CON_POLLO] }
    expect(needsOf(view([excluding(FOODS.zanahoria.id, null)], extra)).get(FOODS.zanahoria.id)!.grams).toBe(300)
    const both = [excluding(FOODS.zanahoria.id, null, 'u1'), excluding(FOODS.zanahoria.id, null)]
    expect(needsOf(view(both, extra)).has(FOODS.zanahoria.id)).toBe(false)
  })
})

describe('lo que se propone', () => {
  const only = (userId: string, day: ReturnType<typeof view>) => day.people.find((person) => person.member.userId === userId)!

  it('«qué encaja ahora» no propone lo que no come', () => {
    const surplus = new Map([[FOODS.pavo.id, { foodId: FOODS.pavo.id, surplusG: 500, usableG: 500, deadline: null, frozenG: 0, expiredOn: null }]])
    const input = {
      shortfall: { proteinMissingG: 30, proteinLow: true, proteinG: 150, kcal: 2000, kcalMissing: 500, kcalLow: true, kcalRoom: 600, pending: [] },
      surplus,
      candidates: new Set([FOODS.pavo.id]),
      foods: view().catalog.foods,
      shakeFoodId: null,
      today: DAY,
    }
    expect(fitNow(input).proposals).toHaveLength(1)
    const excluded = only('u2', view([excluding(FOODS.pavo.id, null)])).exclusions!.own
    expect(fitNow({ ...input, excluded }).proposals).toEqual([])
  })

  it('las líneas que se pueden aligerar son las de su plato', () => {
    const day = view([excluding(FOODS.pollo.id, FOODS.pavo.id)])
    const person = only('u2', day)
    const entry = person.menu.find((item) => item.meal === 'lunch')!
    const lines = cutLines(entry, person.portions!.meals.lunch!, day.catalog)
    expect(lines.map((line) => line.foodId)).toContain(FOODS.pavo.id)
  })

  it('«otra cosa» con un plato de la casa lleva su versión', () => {
    const day = view([excluding(FOODS.zanahoria.id, FOODS.patata.id)])
    const person = only('u2', day)
    const entry = person.menu.find((item) => item.meal === 'dinner')!
    const serving = dishServing(day, person, entry, LENTEJAS_CON_POLLO.id)!
    expect(serving.lines.map((line) => line.foodId)).toContain(FOODS.patata.id)
    expect(serving.lines.map((line) => line.foodId)).not.toContain(FOODS.zanahoria.id)
  })

  it('los avisos de envases abiertos miran lo que de verdad se come', () => {
    const day = view([excluding(FOODS.zanahoria.id, null, 'u1'), excluding(FOODS.zanahoria.id, null)])
    const house = day.menu.find((item) => item.meal === 'lunch')!
    expect([...foodsOfMeal(house, day)]).not.toContain(FOODS.zanahoria.id)
  })
})

describe('para la interfaz', () => {
  const diet = standardDiet()

  it('mealChanges dice qué se quita y qué va en su lugar', () => {
    const day = view([excluding(FOODS.pollo.id, FOODS.pavo.id), excluding(FOODS.zanahoria.id, null)])
    expect(mealChanges(day, 'u2', 'lunch')).toEqual({
      removed: [FOODS.zanahoria.name],
      replaced: [{ from: FOODS.pollo.name, to: FOODS.pavo.name }],
    })
    expect(mealChanges(day, 'u1', 'lunch')).toEqual({ removed: [], replaced: [] })
  })

  it('exclusionUse cuenta los platos y dice si es principal', () => {
    const day = view()
    expect(exclusionUse([diet], day.catalog, FOODS.pollo.id)).toEqual({ dishCount: 1, isMain: true, role: 'main_protein', mainCount: 1 })
    expect(exclusionUse([diet], day.catalog, FOODS.yogur.id)).toEqual({ dishCount: 1, isMain: false, role: null, mainCount: 0 })
    expect(exclusionUse([diet], day.catalog, FOODS.whey.id)).toEqual({ dishCount: 0, isMain: false, role: null, mainCount: 0 })
  })

  it('exclusionPreview da los gramos antes y después y la diferencia', () => {
    const day = view()
    const [preview] = exclusionPreview({ view: day, userId: 'u2', diets: [diet], foodId: FOODS.pollo.id, substituteFoodId: FOODS.pavo.id })
    expect(preview).toMatchObject({ meal: 'lunch', name: LENTEJAS_CON_POLLO.name })
    expect(preview.fromGrams).toBeGreaterThan(0)
    expect(preview.toGrams).toBeGreaterThan(0)
    expect(preview.kcalDiff).not.toBeNull()
    const [removed] = exclusionPreview({ view: day, userId: 'u2', diets: [diet], foodId: FOODS.yogur.id, substituteFoodId: null })
    expect(removed).toMatchObject({ meal: 'snack', fromGrams: 125, toGrams: null })
    expect(removed.kcalDiff).toBeCloseTo(-75, 5)
  })
})

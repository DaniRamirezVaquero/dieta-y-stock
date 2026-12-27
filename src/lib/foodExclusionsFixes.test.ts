// Regresiones de la revisión de la issue 244.
import { describe, expect, it } from 'vitest'
import { DAY, dayData } from '@/test/dayData'
import { dishItem, foodItem, FOODS, ingredient, LENTEJAS_CON_POLLO, main, makeDiet, makeDish, option, slot } from '@/test/dayFixtures'
import { applyCompensation, type LightMeal } from './compensationApply'
import { buildCookingCard } from './cookingCard'
import { buildDayView, mealGroups, type DayView } from './dayView'
import { exclusionMap, personalEntry, potExclusions, type FoodExclusion } from './foodExclusions'
import { personExclusions } from './foodExclusionsDay'
import { mealChanges } from './foodExclusionsView'
import { dishServing, recommendedGrams } from './mealOther'
import type { DayData } from './today'

const excluding = (foodId: string, substituteFoodId: string | null, userId = 'u2'): FoodExclusion => ({ userId, foodId, substituteFoodId })
const view = (exclusions: FoodExclusion[] = [], extra: Partial<DayData> = {}) => buildDayView(dayData({ exclusions, ...extra }), DAY)
const personOf = (day: DayView, userId: string) => day.people.find((person) => person.member.userId === userId)!
const NO_CHANGES = { removed: [], replaced: [] }

describe('olla de una tanda', () => {
  const NEXT = '2026-11-04'
  const dish = makeDish('d-olla', 'Guiso', [
    main(FOODS.pollo, 'main_protein'),
    ingredient(FOODS.zanahoria, { amount: 300, basis: 'batch', countsKcal: true }),
  ])
  const diet = makeDiet('d1', '2026-10-26', [slot('lunch', [option('Guiso', [dishItem(dish)]), option('Otra', [foodItem(FOODS.pan, 60)])])])

  it('quien ese día come otra cosa no cuenta, y todas las fechas dan el mismo conjunto', () => {
    const data = dayData({
      exclusions: [excluding(FOODS.zanahoria.id, null)],
      diets: [diet],
      dietsById: new Map([[diet.id, diet]]),
      dishes: [dish],
      plan: {
        choices: [],
        personChoices: [{ date: NEXT, meal: 'lunch', userId: 'u1', optionId: diet.slots[0].options[1].id }],
        away: [{ date: DAY, meal: 'lunch', userId: 'u1' }],
        batches: [{ id: 'b', dishId: dish.id, cookOn: DAY, meals: [{ date: DAY, meal: 'lunch' }, { date: NEXT, meal: 'lunch' }] }],
      },
    })
    const catalog = { foods: new Map(data.foods.map((food) => [food.id, food])), dishes: new Map(data.dishes.map((item) => [item.id, item])) }
    for (const date of [DAY, NEXT]) {
      const pot = personExclusions(data, buildDayView(data, date).menu, date, catalog)('u2')!.pot.get(dish.id)!
      expect([...pot.keys()]).toEqual([FOODS.zanahoria.id])
    }
  })
})

describe('opciones que no son de la dieta: sin «Sin …» inventados', () => {
  const dinner = (patch: Partial<LightMeal>) => {
    const day = view([excluding(FOODS.patata.id, null)])
    const option = personOf(day, 'u2').menu.find((item) => item.meal === 'dinner')!.option!
    return applyCompensation(day, DAY, { userId: 'u2', date: DAY, meals: [{ meal: 'dinner', optionId: option.id, dropped: false, lines: [], ...patch }] })
  }

  it('cena ligera', () => {
    const day = dinner({ light: { name: 'Yogur', items: [{ foodId: FOODS.yogur.id, grams: 125, units: null }] } })
    expect(mealChanges(day, 'u2', 'dinner')).toEqual(NO_CHANGES)
  })

  it('comida quitada', () => {
    expect(mealChanges(dinner({ dropped: true }), 'u2', 'dinner')).toEqual(NO_CHANGES)
  })

  it('batido que sustituye a la comida', () => {
    const data = dayData({ exclusions: [excluding(FOODS.yogur.id, null)] })
    const profiles = data.profiles.map((profile) =>
      profile.userId === 'u2'
        ? { ...profile, shakeEnabled: true, shakeReplacesMeal: true, shakeMeal: 'snack' as const, shakeFoodId: FOODS.whey.id, proteinGPerKg: 3.5 }
        : profile,
    )
    const day = buildDayView({ ...data, profiles }, DAY)
    expect(personOf(day, 'u2').portions!.meals.snack!.replacedByShake).toBe(true)
    expect(mealChanges(day, 'u2', 'snack')).toEqual(NO_CHANGES)
  })
})

describe('reparto de la olla', () => {
  const card = (exclusion: FoodExclusion) => {
    const day = view()
    const [group] = mealGroups(day, 'lunch')
    const portions = group.people[0].portions!
    const own = { own: exclusionMap([exclusion], 'u2'), pot: new Map() }
    const mine = personalEntry(group.entry, own, day.catalog)
    const swapped = {
      ...portions,
      userId: 'u2',
      meals: {
        ...portions.meals,
        lunch: {
          ...portions.meals.lunch!,
          mains: portions.meals.lunch!.mains.map((item) =>
            item.foodId === exclusion.foodId ? { ...item, foodId: exclusion.substituteFoodId!, grams: item.grams * 3, replaces: item.foodName } : item,
          ),
        },
      },
    }
    return buildCookingCard(group.entry, [portions, swapped], day.catalog, [group.entry, mine]).potShare.map((item) => item.pct)
  }

  it('lo que uno no come va aparte y no pesa en el de nadie', () => {
    expect(card(excluding(FOODS.zanahoria.id, null))).toEqual([50, 50])
  })

  it('el principal sustituido y el que sustituye van aparte', () => {
    expect(card(excluding(FOODS.pollo.id, FOODS.pavo.id))).toEqual([50, 50])
  })
})

describe('otra cosa', () => {
  it('sin objetivo, el principal sustituido sale con una ración, no a 0 g', () => {
    const day = view([excluding(FOODS.pollo.id, FOODS.pavo.id)], { profiles: [] })
    const person = personOf(day, 'u2')
    const entry = person.menu.find((item) => item.meal === 'dinner')!
    const serving = dishServing(day, person, entry, LENTEJAS_CON_POLLO.id)!
    expect(serving.lines.find((line) => line.foodId === FOODS.pavo.id)!.grams).toBeGreaterThan(0)
  })

  it('lo ya apuntado cuenta aunque sea de lo que no come', () => {
    const others = [{ key: 'a', kind: 'food' as const, foodId: FOODS.salmon.id, grams: 100 }]
    const recommended = (exclusions: FoodExclusion[]) => {
      const day = view(exclusions)
      const person = personOf(day, 'u2')
      const entry = person.menu.find((item) => item.meal === 'dinner')!
      return recommendedGrams(day, person, entry, FOODS.pollo, others)
    }
    expect(recommended([excluding(FOODS.salmon.id, null)])).toBe(recommended([]))
  })
})

describe('potExclusions', () => {
  it('no pone en la olla un sustituto que otro comensal tampoco come', () => {
    const maps = new Map([
      ['a', new Map<string, string | null>([['z', 'p']])],
      ['b', new Map<string, string | null>([['z', null], ['p', null]])],
    ])
    expect([...potExclusions(['a', 'b'], maps)]).toEqual([['z', null]])
  })
})

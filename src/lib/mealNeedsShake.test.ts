import { describe, expect, it } from 'vitest'
import type { MealAddition } from '@/lib/mealAdditions'
import type { MealNeed } from '@/lib/mealNeeds'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { FOODS, makeDiet, slot } from '@/test/dayFixtures'
import { shakeDosesFor, shakeMealsFor, withShakes } from './mealNeedsShake'

// Con tanta proteína por cubrir, el día pide batido en la merienda de Daniel.
const WITH_SHAKE = { ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id }

const added: MealAddition = {
  id: 'a1',
  date: DAY,
  meal: 'mid_morning',
  userId: 'u1',
  foodId: FOODS.whey.id,
  grams: 30,
  kind: 'shake',
}

describe('shakeMealsFor', () => {
  it('el batido del plan va en su comida, solo para quien lo toma', () => {
    const data = dayData({ profiles: [WITH_SHAKE, LAURA_PROFILE] })
    expect(shakeMealsFor(data, [DAY])).toEqual([{ date: DAY, meal: 'snack', userId: 'u1' }])
  })

  it('un batido añadido a mano también cuenta, sin batido en el perfil', () => {
    const data = dayData({ additions: [added] })
    expect(shakeMealsFor(data, [DAY])).toEqual([{ date: DAY, meal: 'mid_morning', userId: 'u1' }])
  })

  it('movido (un añadido en otra comida), sigue al batido', () => {
    const data = dayData({ profiles: [WITH_SHAKE, LAURA_PROFILE], additions: [added] })
    expect(shakeMealsFor(data, [DAY])).toEqual([{ date: DAY, meal: 'mid_morning', userId: 'u1' }])
  })

  it('cuando sustituye a la comida, se sigue avisando en ella', () => {
    const data = dayData({ profiles: [{ ...WITH_SHAKE, shakeReplacesMeal: true }, LAURA_PROFILE] })
    expect(shakeMealsFor(data, [DAY])).toEqual([{ date: DAY, meal: 'snack', userId: 'u1' }])
  })

  it('un batido añadido en una comida marcada fuera no avisa', () => {
    const data = dayData({
      additions: [added],
      plan: { choices: [], personChoices: [], batches: [], away: [{ date: DAY, meal: 'mid_morning', userId: 'u1' }] },
    })
    expect(shakeMealsFor(data, [DAY])).toEqual([])
  })

  it('ni en una comida libre', () => {
    const diet = makeDiet('d1', '2026-10-26', [slot('mid_morning', [], { isFree: true })])
    const data = dayData({ additions: [added], diets: [diet], dietsById: new Map([[diet.id, diet]]) })
    expect(shakeMealsFor(data, [DAY])).toEqual([])
  })

  it('sin batido nadie sale', () => {
    expect(shakeMealsFor(dayData(), [DAY])).toEqual([])
  })

  it('sin perfiles no hay batido del plan', () => {
    expect(shakeMealsFor(dayData({ profiles: [] }), [DAY])).toEqual([])
  })
})

describe('withShakes', () => {
  const lunch: MealNeed = { date: DAY, meal: 'lunch', foodIds: ['f'], dishIds: [], dinerIds: ['u1'], foodGrams: {} }

  it('apunta en cada comida quién tiene el batido', () => {
    const result = withShakes(
      [lunch],
      [
        { date: DAY, meal: 'lunch', userId: 'u2' },
        { date: DAY, meal: 'lunch', userId: 'u1' },
      ],
    )
    expect(result).toEqual([{ ...lunch, shakeUserIds: ['u1', 'u2'] }])
  })

  it('una comida del batido que no estaba (no lleva nada más) se crea sin comensales', () => {
    expect(withShakes([lunch], [{ date: DAY, meal: 'snack', userId: 'u1' }])).toEqual([
      { ...lunch, shakeUserIds: [] },
      { date: DAY, meal: 'snack', foodIds: [], dishIds: [], dinerIds: [], foodGrams: {}, shakeUserIds: ['u1'] },
    ])
  })
})

describe('shakeDosesFor', () => {
  it('sube la dosis de cada batido y si la comida es solo eso', () => {
    const [dose] = shakeDosesFor(dayData({ profiles: [WITH_SHAKE, LAURA_PROFILE] }), [DAY])
    expect(dose).toMatchObject({ date: DAY, meal: 'snack', user_id: 'u1', food_id: FOODS.whey.id, only: false })
    expect(dose.grams).toBeGreaterThan(0)
  })

  it('sin batido no hay dosis', () => {
    expect(shakeDosesFor(dayData(), [DAY])).toEqual([])
  })
})

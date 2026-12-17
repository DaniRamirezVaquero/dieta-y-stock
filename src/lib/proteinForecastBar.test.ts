import { describe, expect, it } from 'vitest'
import { projectedDay } from '@/lib/dayProjection'
import { buildDayView } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { withAutoAway } from '@/lib/mealAutoAway'
import { plannedMealMacros } from '@/lib/mealIntake'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { FOODS, foodItem, makeDiet, option, slot } from '@/test/dayFixtures'
import { expectedProtein, proteinForecast, proteinLow } from './proteinForecast'

// Por la mañana: el almuerzo aún no ha llegado.
const MORNING = new Date(`${DAY}T10:00:00`)
const shaky = { ...DANIEL_PROFILE, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeMeal: 'mid_morning' as const }
const diet = makeDiet('d1', '2026-10-26', [
  slot('breakfast', [option('Tostadas', [foodItem(FOODS.pavo, 40)])]),
  slot('mid_morning', [option('Yogur', [foodItem(FOODS.yogur, 125)])]),
  slot('lunch', [], { isFree: true }),
  slot('dinner', [option('Pollo', [foodItem(FOODS.pollo, 300)])]),
])
const build = (extra: Parameters<typeof dayData>[0] = {}) =>
  buildDayView(dayData({ profiles: [shaky, LAURA_PROFILE], diets: [diet], dietsById: new Map([[diet.id, diet]]), ...extra }), DAY)
const breakfast: MealConfirmation = {
  date: DAY,
  meal: 'breakfast',
  missing: [],
  logs: [{ userId: 'u1', status: 'eaten', awaySize: null, macros: { kcal: 300, protein: 20, carbs: 30, fat: 8 } }],
}
const barProtein = (view: ReturnType<typeof build>, confirmations: MealConfirmation[]) =>
  projectedDay(view, view.people[0], confirmations, DAY).protein

describe('la previsión del aviso coincide con la de la barra', () => {
  it('con una comida libre que aún no ha llegado', () => {
    const view = build()
    const bar = barProtein(view, [breakfast])

    expect(proteinForecast(view, [breakfast], DAY, MORNING, 'u1')!.forecastG).toBeCloseTo(bar, 5)
    expect(expectedProtein(view, [breakfast], DAY, 'u1')).toBeCloseTo(bar, 5)
    expect(proteinLow(view, [breakfast], DAY, MORNING, 'u1')?.forecastG ?? bar).toBeCloseTo(bar, 5)
  })

  it('con una comida fuera del plan, antes y después de su hora', () => {
    const view = build({ plan: { choices: [], personChoices: [], away: [{ date: DAY, meal: 'dinner', userId: 'u1' }], batches: [] } })
    for (const now of [MORNING, new Date(`${DAY}T23:00:00`)]) {
      const confirmations = withAutoAway({ ...view, confirmations: [breakfast] }, DAY, now)
      expect(expectedProtein(view, confirmations, DAY, 'u1')).toBeCloseTo(barProtein(view, confirmations), 5)
    }
  })

  it('la comida fuera cuenta en la barra con su parte del objetivo, no como cero', () => {
    const view = build({ plan: { choices: [], personChoices: [], away: [{ date: DAY, meal: 'dinner', userId: 'u1' }], batches: [] } })

    const person = view.people[0]
    const share = (meal: 'lunch' | 'dinner') => plannedMealMacros(person, meal, view.menu)!.protein
    expect(share('dinner')).toBeGreaterThan(0)
    expect(barProtein(view, [])).toBeCloseTo(person.portions!.planned.protein + share('lunch') + share('dinner'), 5)
  })
})

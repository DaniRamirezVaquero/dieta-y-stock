import { describe, expect, it } from 'vitest'
import type { Food } from '@/lib/foods'
import { equivalentGrams, compensation, swapMacro } from '@/lib/mealSwap'
import type { IngredientRole } from '@/lib/catalogLabels'
import { PERSON_MAX_GRAMS } from '@/lib/amountLimits'

function food(overrides: Partial<Food> & Pick<Food, 'name' | 'kcal' | 'protein' | 'carbs' | 'fat'>): Food {
  return {
    id: overrides.name, category: 'other', store: 'other', location: 'pantry', isStaple: false,
    keeping: 'keeps', stockMode: 'weighed', openDays: null, thawNeeded: true, openedLocation: null, household: false, maxServingG: null, mainKind: null,
    portionStepG: null, portionUnitId: null, purchaseStepG: null, purchaseUnitId: null, units: [],
    mercadonaProduct: null, ...overrides,
  }
}

const sweetPotato = food({ name: 'sweet potato', kcal: 86, protein: 1.6, carbs: 20, fat: 0.1 })
const potato = food({ name: 'potato', kcal: 77, protein: 2, carbs: 17, fat: 0.1 })
const chicken = food({ name: 'chicken', kcal: 165, protein: 31, carbs: 0, fat: 3.6 })
const turkey = food({ name: 'turkey', kcal: 135, protein: 29, carbs: 0, fat: 1 })

describe('mealSwap', () => {
  it('matches carbohydrate grams and rounds to 5 g', () => {
    expect(equivalentGrams({ from: sweetPotato, grams: 200, to: potato, macro: 'carbs' })).toBe(235)
  })
  it('matches protein grams', () => {
    expect(equivalentGrams({ from: chicken, grams: 150, to: turkey, macro: 'protein' })).toBe(160)
  })
  it('returns null when the destination has none of the macro', () => {
    const oil = food({ name: 'oil', kcal: 884, protein: 0, carbs: 0, fat: 100 })
    expect(equivalentGrams({ from: sweetPotato, grams: 100, to: oil, macro: 'carbs' })).toBeNull()
  })
  it('calculates only the uneaten planned amount', () => {
    expect(compensation({ planned: 200, eaten: 100, from: sweetPotato, to: potato, macro: 'carbs' })).toBe(120)
    expect(compensation({ planned: 100, eaten: 100, from: sweetPotato, to: potato, macro: 'carbs' })).toBeNull()
    expect(compensation({ planned: 100, eaten: 120, from: sweetPotato, to: potato, macro: 'carbs' })).toBeNull()
  })
  it('rounds using the destination portion step', () => {
    const stepped = food({ name: 'stepped potato', kcal: 77, protein: 2, carbs: 17, fat: 0.1, portionStepG: 50 })
    expect(equivalentGrams({ from: sweetPotato, grams: 200, to: stepped, macro: 'carbs' })).toBe(250)
  })
  it('caps the result at what one person can log', () => {
    const lean = food({ name: 'lean', kcal: 100, protein: 100, carbs: 1, fat: 1 })
    expect(equivalentGrams({ from: sweetPotato, grams: PERSON_MAX_GRAMS, to: lean, macro: 'carbs' })).toBe(PERSON_MAX_GRAMS)
  })
  it('uses at least one valid portion step and rejects nonpositive input', () => {
    const tiny = food({ name: 'tiny', kcal: 1, protein: 1, carbs: 1000, fat: 1, portionStepG: 0 })
    expect(equivalentGrams({ from: sweetPotato, grams: 0.01, to: tiny, macro: 'carbs' })).toBe(5)
    expect(equivalentGrams({ from: sweetPotato, grams: 0, to: potato, macro: 'carbs' })).toBeNull()
  })
  it('selects a macro for every ingredient role', () => {
    const roles: IngredientRole[] = ['main_carb', 'main_protein', 'peripheral', 'staple']
    expect(roles.map(swapMacro)).toEqual(['carbs', 'protein', 'kcal', 'kcal'])
    expect(swapMacro('line')).toBe('kcal')
  })
})

describe('lo que se cuenta por unidades', () => {
  const egg = food({ name: 'egg', kcal: 143, protein: 12.5, carbs: 1, fat: 10, units: [{ id: 'u', name: 'huevo', grams: 60 }], portionUnitId: 'u' })

  it('iguala en unidades enteras de ración, al menos una', () => {
    expect(equivalentGrams({ from: chicken, grams: 150, to: egg, macro: 'protein' })).toBe(360)
    expect(equivalentGrams({ from: chicken, grams: 5, to: egg, macro: 'protein' })).toBe(60)
  })
})

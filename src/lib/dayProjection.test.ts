import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { projectedDay } from './dayProjection'

const view = buildDayView(dayData({ profiles: [DANIEL_PROFILE, LAURA_PROFILE] }), DAY)
const person = view.people[0]

const lunchLog = (kcal: number, protein: number): MealConfirmation => ({
  date: DAY,
  meal: 'lunch',
  missing: [],
  logs: [{ userId: 'u1', status: 'adjusted', awaySize: null, macros: { kcal, protein, carbs: 0, fat: 0 } }],
})

describe('projectedDay', () => {
  it('sin nada confirmado es el plan del día', () => {
    const planned = person.portions!.planned
    expect(projectedDay(view, person, [], DAY).protein).toBeCloseTo(planned.protein, 5)
  })

  it('una comida confirmada con menos baja la proyección en lo que no se comió, sin tocar el resto', () => {
    const lunchPlanned = person.portions!.meals.lunch!.macros
    const half = lunchPlanned.protein / 2
    const projected = projectedDay(view, person, [lunchLog(lunchPlanned.kcal / 2, half)], DAY)
    expect(projected.protein).toBeCloseTo(person.portions!.planned.protein - half, 5)
  })

  it('una comida confirmada con más sube la proyección', () => {
    const lunchPlanned = person.portions!.meals.lunch!.macros
    const projected = projectedDay(view, person, [lunchLog(lunchPlanned.kcal * 2, lunchPlanned.protein * 2)], DAY)
    expect(projected.protein).toBeCloseTo(person.portions!.planned.protein + lunchPlanned.protein, 5)
  })

  it('lo que se añade a una comida sin confirmar sube la proyección al momento', () => {
    const added = { kcal: 25, protein: 5, carbs: 0, fat: 0 }
    const withAddition = { ...person, addedMacros: { snack: added } }
    const before = projectedDay(view, person, [], DAY)
    const after = projectedDay(view, withAddition, [], DAY)
    expect(after.protein - before.protein).toBeCloseTo(5, 5)
    expect(after.kcal - before.kcal).toBeCloseTo(25, 5)
  })
})

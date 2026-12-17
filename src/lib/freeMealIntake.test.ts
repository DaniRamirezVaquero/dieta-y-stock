import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { dayIntake, plannedMealMacros } from '@/lib/mealIntake'
import type { MealConfirmation } from '@/lib/mealLogs'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { DANIEL_PROFILE, DAY, dayData } from '@/test/dayData'
import { FOODS, foodItem, makeDiet, option, slot } from '@/test/dayFixtures'
import { eatenOn, freeMealIntake } from './freeMealIntake'

// Desayuno fijo y cena libre.
const diet = makeDiet('d1', '2026-10-26', [
  slot('breakfast', [option('Tostadas', [foodItem(FOODS.pan, 2, { name: 'tostada', grams: 30 })])]),
  slot('dinner', [], { isFree: true }),
])
const view = (extra = {}) => buildDayView(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), ...extra }), DAY)
const day = view()
const DINNER_START = new Date(`${DAY}T21:00:00`)
const BEFORE = new Date(`${DAY}T20:59:00`)

describe('freeMealIntake', () => {
  it('antes de su hora de confirmar no cuenta', () => {
    expect(freeMealIntake(day, [], DAY, BEFORE, 'u1')).toBeNull()
  })

  it('desde su hora cuenta su parte del objetivo del día', () => {
    const expected = plannedMealMacros(day.people[0], 'dinner', day.menu)
    expect(expected?.kcal).toBeGreaterThan(0)
    expect(freeMealIntake(day, [], DAY, DINNER_START, 'u1')).toEqual(expected)
  })

  it('cuenta desde la hora personal, no desde la de por defecto (regresión)', () => {
    const late = { ...DEFAULT_MEAL_TIMES, workday: { ...DEFAULT_MEAL_TIMES.workday, dinner: '22:30' } }
    const personal = view({ mealTimes: new Map([['u1', late]]) })
    expect(freeMealIntake(personal, [], DAY, DINNER_START, 'u1')).toBeNull()
    expect(freeMealIntake(personal, [], DAY, new Date(`${DAY}T22:00:00`), 'u1')).not.toBeNull()
  })

  it('un día pasado cuenta; uno futuro, no', () => {
    expect(freeMealIntake(day, [], DAY, new Date('2026-11-04T08:00:00'), 'u1')).not.toBeNull()
    expect(freeMealIntake(day, [], DAY, new Date('2026-11-02T23:00:00'), 'u1')).toBeNull()
  })

  it('sin objetivo, null', () => {
    const sinMedida = view({ profiles: [DANIEL_PROFILE] })
    expect(freeMealIntake(sinMedida, [], DAY, DINNER_START, 'u2')).toBeNull()
  })

  it('las comidas que no son libres no cuentan aquí', () => {
    const normal = buildDayView(dayData(), DAY)
    expect(freeMealIntake(normal, [], DAY, new Date('2026-11-04T08:00:00'), 'u1')).toBeNull()
  })

  it('con un registro free no deriva la normal', () => {
    const confirmations: MealConfirmation[] = [{ date: DAY, meal: 'dinner', missing: [], logs: [{ userId: 'u1', status: 'free', awaySize: 'heavy', macros: null }] }]
    expect(freeMealIntake(day, confirmations, DAY, DINNER_START, 'u1')).toBeNull()
  })
})

describe('eatenOn', () => {
  const log = { userId: 'u1', status: 'eaten' as const, awaySize: null, macros: { kcal: 300, protein: 10, carbs: 20, fat: 5 } }
  const confirmations: MealConfirmation[] = [{ date: DAY, meal: 'breakfast', missing: [], logs: [log] }]

  it('suma las confirmaciones y las libres', () => {
    const free = freeMealIntake(day, confirmations, DAY, DINNER_START, 'u1')
    const total = eatenOn(day, confirmations, DAY, DINNER_START, 'u1')
    expect(total?.kcal).toBeCloseTo(300 + (free?.kcal ?? 0))
    expect(dayIntake(confirmations, 'u1')?.kcal).toBe(300)
  })

  it('la libre marcada copiosa cuenta sus macros guardados sin sumar la normal', () => {
    const saved = { kcal: 900, protein: 40, carbs: 90, fat: 35 }
    const marked: MealConfirmation[] = [...confirmations, { date: DAY, meal: 'dinner', missing: [], logs: [{ userId: 'u1', status: 'free', awaySize: 'heavy', macros: saved }] }]
    const total = eatenOn(day, marked, DAY, DINNER_START, 'u1')
    expect(total).toEqual({ kcal: 1200, protein: 50, carbs: 110, fat: 40 })
  })

  it('sin nada que cuente, null', () => {
    expect(eatenOn(day, [], DAY, BEFORE, 'u1')).toBeNull()
  })
})

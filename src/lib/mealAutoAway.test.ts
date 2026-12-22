import { describe, expect, it } from 'vitest'
import { buildDayView, isNoPlanDay } from '@/lib/dayView'
import { plannedMealMacros } from '@/lib/mealIntake'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import type { PlanAway } from '@/lib/planResolve'
import type { DayData } from '@/lib/today'
import { DANIEL_PROFILE, DAY, dayData } from '@/test/dayData'
import { withAutoAway } from './mealAutoAway'

const away = (userId: string): PlanAway => ({ date: DAY, meal: 'lunch', userId })
// Día sin plan (mejora 104): fuera en todas las comidas que piden confirmación.
const allDay = (userId: string): PlanAway[] =>
  (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => ({ date: DAY, meal, userId }))
const BOTH = [away('u1'), away('u2')]
const view = (entries: PlanAway[], extra: Partial<DayData> = {}) =>
  buildDayView(dayData({ plan: { personChoices: [], choices: [], away: entries, batches: [] }, ...extra }), DAY)
const NEXT_DAY = new Date('2026-11-04T10:00:00')
const eaten = (userId: string): MealLog => ({ userId, status: 'eaten', awaySize: null, macros: null })
const real = (logs: MealLog[], date = DAY): MealConfirmation => ({ date, meal: 'lunch', missing: [], logs })

describe('withAutoAway', () => {
  it('con toda la casa fuera, da la comida por resuelta como «Fuera · normal»', () => {
    const day = view(BOTH)
    const result = withAutoAway(day, DAY, NEXT_DAY)

    expect(result).toEqual([
      {
        date: DAY,
        meal: 'lunch',
        missing: [],
        auto: true,
        logs: day.people.map((person) => ({
          userId: person.member.userId,
          status: 'away',
          awaySize: 'normal',
          auto: true,
          macros: plannedMealMacros(person, 'lunch', person.menu),
        })),
      },
    ])
    expect(result[0].logs[0].macros?.kcal).toBeGreaterThan(0)
  })

  it('con solo una persona fuera, resuelve la suya y la otra sigue sin registro', () => {
    const [confirmation] = withAutoAway(view([away('u2')]), DAY, NEXT_DAY)

    expect(confirmation.auto).toBe(true)
    expect(confirmation.logs.map((log) => [log.userId, log.status, log.auto])).toEqual([['u2', 'away', true]])
  })

  it('el registro real de la otra persona se queda y se le añade el automático', () => {
    const day = view([away('u2')], { confirmations: [real([eaten('u1')])] })
    const [confirmation] = withAutoAway(day, DAY, NEXT_DAY)

    expect(confirmation.auto).toBeUndefined()
    expect(confirmation.logs.map((log) => [log.userId, log.status, log.auto])).toEqual([
      ['u1', 'eaten', undefined],
      ['u2', 'away', true],
    ])
  })

  it('el registro real de quien estaba fuera manda', () => {
    const day = view([away('u2')], { confirmations: [real([eaten('u2')])] })
    expect(withAutoAway(day, DAY, NEXT_DAY)).toEqual([real([eaten('u2')])])
  })

  it('devuelve solo las confirmaciones de ese día: la de otra fecha no entra ni tapa nada', () => {
    const day = view(BOTH, { confirmations: [real([eaten('u1')], '2026-11-02')] })
    const result = withAutoAway(day, DAY, NEXT_DAY)

    expect(result).toHaveLength(1)
    expect(result[0].logs).toHaveLength(2)
    expect(result[0].date).toBe(DAY)
  })

  it('cada persona fuera cuenta a su hora, no a la de por defecto (regresión)', () => {
    const late = { ...DEFAULT_MEAL_TIMES, workday: { ...DEFAULT_MEAL_TIMES.workday, lunch: '15:30' } }
    const day = view(BOTH, { mealTimes: new Map([['u2', late]]) })
    const usersAt = (time: string) => withAutoAway(day, DAY, new Date(`${DAY}T${time}:00`))[0]?.logs.map((log) => log.userId)

    expect(usersAt('14:00')).toEqual(['u1'])
    expect(usersAt('15:00')).toEqual(['u1', 'u2'])
  })

  it('hoy, solo desde la hora de confirmar', () => {
    expect(withAutoAway(view(BOTH), DAY, new Date(`${DAY}T13:59:00`))).toEqual([])
    expect(withAutoAway(view(BOTH), DAY, new Date(`${DAY}T14:00:00`))).toHaveLength(1)
  })

  it('un día futuro nunca', () => {
    expect(withAutoAway(view(BOTH), DAY, new Date('2026-11-02T23:00:00'))).toEqual([])
  })

  it('una comida libre no se resuelve sola', () => {
    const day = view(BOTH)
    const menu = day.menu.map((entry) => ({ ...entry, isFree: true }))
    expect(withAutoAway({ ...day, menu }, DAY, NEXT_DAY)).toEqual([])
  })

  it('en un día sin plan no se deriva nada, ni antes ni después de la hora', () => {
    const day = view([...allDay('u1'), ...allDay('u2')])
    expect(day.people.every((person) => isNoPlanDay(person, day.menu))).toBe(true)
    expect(withAutoAway(day, DAY, new Date(`${DAY}T13:59:00`))).toEqual([])
    expect(withAutoAway(day, DAY, NEXT_DAY)).toEqual([])
  })

  it('en «Casa» mixto solo se deriva la comida suelta fuera de quien conserva el plan', () => {
    const day = view([...allDay('u1'), away('u2')])
    const result = withAutoAway(day, DAY, NEXT_DAY)
    expect(result).toHaveLength(1)
    expect(result[0].logs.map((log) => [log.userId, log.status, log.auto])).toEqual([['u2', 'away', true]])
  })

  it('una sola comida fuera no es un día sin plan', () => {
    const day = view(BOTH)
    expect(day.people.some((person) => isNoPlanDay(person, day.menu))).toBe(false)
  })

  it('quien no tiene objetivo queda sin macros', () => {
    const result = withAutoAway(view(BOTH, { profiles: [DANIEL_PROFILE] }), DAY, NEXT_DAY)
    expect(result[0].logs.find((log) => log.userId === 'u2')?.macros).toBeNull()
  })
})

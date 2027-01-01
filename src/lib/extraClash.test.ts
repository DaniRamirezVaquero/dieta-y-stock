import { describe, expect, it } from 'vitest'
import { clashingMeal } from '@/lib/extraClash'
import { buildDayView } from '@/lib/dayView'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { DAY, dayData } from '@/test/dayData'

const view = buildDayView(dayData(), DAY)
const at = (time: string, userIds = ['u1', 'u2'], from = view) =>
  clashingMeal(from, { date: DAY, time, userIds, times: DEFAULT_MEAL_TIMES })?.meal ?? null

const shift = (time: string, minutes: number) => {
  const total = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) + minutes
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

describe('clashingMeal', () => {
  const snack = DEFAULT_MEAL_TIMES.workday.snack.slice(0, 5)

  it('avisa hasta 30 minutos y no más', () => {
    expect(at(shift(snack, 30))).toBe('snack')
    expect(at(shift(snack, -30))).toBe('snack')
    expect(at(shift(snack, 31))).not.toBe('snack')
  })

  it('no cuenta si quienes se eligen comen fuera o ya la apuntaron', () => {
    const away = { ...view, people: view.people.map((person) => (person.member.userId === 'u1' ? { ...person, awayMeals: ['snack' as const] } : person)) }
    expect(at(snack, ['u1'], away)).toBeNull()
    expect(at(snack, ['u1', 'u2'], away)).toBe('snack')
    const logged = {
      ...view,
      confirmations: [{ date: DAY, meal: 'snack' as const, missing: [], logs: [{ userId: 'u1', status: 'eaten' as const, awaySize: null, macros: null }] }],
    }
    expect(at(snack, ['u1'], logged)).toBeNull()
  })

  it('sin hora válida no hay nada', () => {
    expect(at('')).toBeNull()
  })
})

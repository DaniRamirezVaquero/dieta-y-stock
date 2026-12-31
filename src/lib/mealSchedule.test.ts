import { describe, expect, it } from 'vitest'
import {
  currentMeal,
  DEFAULT_MEAL_TIME,
  DEFAULT_MEAL_TIMES,
  dayKindOf,
  mealTimeOf,
  type MealTimes, mealOrderErrors} from './mealSchedule'

const ALL = ['breakfast', 'mid_morning', 'lunch', 'snack', 'dinner'] as const
const at = (hours: number, minutes: number) => new Date(2026, 10, 3, hours, minutes)

describe('currentMeal', () => {
  it('a mediodía toca el almuerzo', () => {
    expect(currentMeal([...ALL], at(13, 0))).toBe('lunch')
  })
  it('el almuerzo dura hasta 90 minutos después de su hora', () => {
    expect(currentMeal([...ALL], at(15, 59))).toBe('lunch')
    expect(currentMeal([...ALL], at(16, 1))).toBe('snack')
  })
  it('de madrugada toca el desayuno', () => {
    expect(currentMeal([...ALL], at(6, 0))).toBe('breakfast')
  })
  it('pasadas todas las comidas no hay ninguna', () => {
    expect(currentMeal([...ALL], at(23, 30))).toBeNull()
  })
  it('solo considera las comidas que se le pasan', () => {
    expect(currentMeal(['breakfast', 'dinner'], at(13, 0))).toBe('dinner')
    expect(currentMeal([], at(13, 0))).toBeNull()
  })
})

describe('horario por persona', () => {
  const times: MealTimes = {
    workday: { ...DEFAULT_MEAL_TIME, lunch: '13:00' },
    weekend: { ...DEFAULT_MEAL_TIME, lunch: '15:30' },
  }

  it('dayKindOf separa laborables y fin de semana', () => {
    expect(dayKindOf('2026-11-13')).toBe('workday') // viernes
    expect(dayKindOf('2026-11-14')).toBe('weekend') // sábado
    expect(dayKindOf('2026-11-15')).toBe('weekend') // domingo
    expect(dayKindOf('2026-11-16')).toBe('workday') // lunes
  })

  it('mealTimeOf usa las horas del tipo de día', () => {
    expect(mealTimeOf(times, 'lunch', '2026-11-13')).toBe('13:00')
    expect(mealTimeOf(times, 'lunch', '2026-11-14')).toBe('15:30')
  })

  it('currentMeal un laborable: el almuerzo a las 13:00 dura hasta las 14:30', () => {
    const friday = (hours: number, minutes: number) => new Date(2026, 10, 13, hours, minutes)
    expect(currentMeal([...ALL], friday(14, 29), times)).toBe('lunch')
    expect(currentMeal([...ALL], friday(14, 31), times)).toBe('snack')
  })

  it('currentMeal el sábado usa las horas de fin de semana', () => {
    const saturday = (hours: number, minutes: number) => new Date(2026, 10, 14, hours, minutes)
    expect(currentMeal([...ALL], saturday(16, 0), times)).toBe('lunch')
    expect(currentMeal([...ALL], saturday(17, 1), times)).toBe('snack')
  })

  it('sin horario propio se usan las horas por defecto', () => {
    expect(DEFAULT_MEAL_TIMES.workday).toEqual(DEFAULT_MEAL_TIME)
    expect(DEFAULT_MEAL_TIMES.weekend).toEqual(DEFAULT_MEAL_TIME)
  })
})

describe('mealOrderErrors', () => {
  const times = DEFAULT_MEAL_TIMES.workday

  it('acepta las horas en orden, también una cena pasada la medianoche', () => {
    expect(mealOrderErrors(times, '04:00')).toEqual({})
    expect(mealOrderErrors({ ...times, dinner: '00:30' }, '04:00')).toEqual({})
  })

  it('rechaza una cena de madrugada y un desayuno de noche', () => {
    expect(Object.keys(mealOrderErrors({ ...times, dinner: '06:00' }, '04:00'))).toEqual(['dinner'])
    expect(Object.keys(mealOrderErrors({ ...times, breakfast: '23:59' }, '04:00'))).toEqual(['mid_morning'])
  })

  it('un desayuno antes de que empiece el día se marca en el desayuno', () => {
    expect(Object.keys(mealOrderErrors({ ...times, breakfast: '05:30' }, '06:00'))).toEqual(['breakfast'])
  })
})

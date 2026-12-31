import { isoWeekday, todayISO } from '@/lib/dates'
import { MEAL_LABEL, MEAL_ORDER, type MealType } from '@/lib/dietLabels'

// Horas por defecto de cada comida. Se repiten en SQL (private.default_meal_time): tienen que coincidir.
export const DEFAULT_MEAL_TIME: Record<MealType, string> = {
  breakfast: '08:00',
  mid_morning: '11:00',
  lunch: '14:30',
  snack: '18:00',
  dinner: '21:30',
}
// Una comida sigue siendo «Ahora» hasta 90 min después de su hora.
export const NOW_WINDOW_MIN = 90
const MINUTES_PER_HOUR = 60

const minutesOf = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * MINUTES_PER_HOUR + minutes
}

export type DayKind = 'workday' | 'weekend'
export const DAY_KINDS: DayKind[] = ['workday', 'weekend']
export type MealTimes = Record<DayKind, Record<MealType, string>>

export const DEFAULT_MEAL_TIMES: MealTimes = {
  workday: { ...DEFAULT_MEAL_TIME },
  weekend: { ...DEFAULT_MEAL_TIME },
}

const FIRST_WEEKEND_WEEKDAY = 6

// Sábado y domingo son fin de semana; el resto, laborable.
export const dayKindOf = (date: string): DayKind => (isoWeekday(date) >= FIRST_WEEKEND_WEEKDAY ? 'weekend' : 'workday')

export const mealTimeOf = (times: MealTimes, meal: MealType, date: string): string => times[dayKindOf(date)][meal]

// La primera comida (en el orden dado) cuya hora + 90 min aún no ha pasado; null si ya pasaron todas.
export function currentMeal(meals: MealType[], now: Date, times: MealTimes = DEFAULT_MEAL_TIMES): MealType | null {
  const nowMinutes = now.getHours() * MINUTES_PER_HOUR + now.getMinutes()
  const today = todayISO(now)
  return meals.find((meal) => minutesOf(mealTimeOf(times, meal, today)) + NOW_WINDOW_MIN > nowMinutes) ?? null
}

const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR

export type MealOrderErrors = Partial<Record<MealType, string>>

// Las comidas que caen antes que la anterior, contando el día desde que empieza (`dayStart`): una cena a las 00:30 vale.
export function mealOrderErrors(times: Record<MealType, string>, dayStart: string): MealOrderErrors {
  const errors: MealOrderErrors = {}
  // Un desayuno anterior al comienzo del día se dice en el desayuno, no en la comida que le sigue.
  const early = times.breakfast !== '' && times.breakfast < dayStart && minutesOf(dayStart) - minutesOf(times.breakfast) < MINUTES_PER_DAY / 2
  if (early) errors.breakfast = `No puede ser antes de que empiece el día (${dayStart}).`
  const start = minutesOf(early ? times.breakfast : dayStart)
  const sinceStart = (meal: MealType) => (minutesOf(times[meal]) - start + MINUTES_PER_DAY) % MINUTES_PER_DAY
  MEAL_ORDER.slice(1).forEach((meal, index) => {
    const previous = MEAL_ORDER[index]
    if (sinceStart(meal) < sinceStart(previous)) {
      errors[meal] = `No puede ser antes que ${MEAL_LABEL[previous].toLowerCase()} (${times[previous]}).`
    }
  })
  return errors
}

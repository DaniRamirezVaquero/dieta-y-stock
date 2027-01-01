import { isValidISODate, todayISO } from '@/lib/dates'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { EXTRA_DEFAULT_TITLE, type ExtraMeal, type ExtraSize } from '@/lib/extraMeals'
import { CONFIRM_EARLY_MIN } from '@/lib/pendingMeals'
import { NOW_WINDOW_MIN, mealTimeOf, type MealTimes } from '@/lib/mealSchedule'
import type { AwaySize } from '@/lib/mealLogs'

// Lo que pinta la comida puntual en «Hoy» y en su formulario, sin React: títulos, «Ahora» y tamaños.

const MINUTES_PER_HOUR = 60
const minutesOf = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * MINUTES_PER_HOUR + minutes
}

// «8:00» en lugar de «08:00», como las comidas fijas.
export const timeText = (time: string): string => time.replace(/^0/, '')

// El título de la tarjeta: el nombre y, sin él, lo escrito por la primera persona que lo escribió (en «Hoy» no queda
// una tarjeta sin título).
export function extraCardTitle(extra: Pick<ExtraMeal, 'name' | 'people'>): string {
  return extra.name || extra.people.find((person) => person.estimate?.text)?.estimate?.text || EXTRA_DEFAULT_TITLE
}

// ¿Ofrece ya sus fichas plegada? Como las comidas fijas: días pasados siempre y hoy desde 30 min antes de su hora.
export function extraConfirmable(extra: Pick<ExtraMeal, 'date' | 'time'>, now: Date): boolean {
  const today = todayISO(now)
  if (extra.date !== today) return extra.date < today
  return now.getHours() * MINUTES_PER_HOUR + now.getMinutes() >= minutesOf(extra.time) - CONFIRM_EARLY_MIN
}

type NowInput = {
  extra: Pick<ExtraMeal, 'date' | 'time' | 'people'>
  today: string
  now: Date
  // La comida fija marcada «Ahora» (la primera cuya hora + 90 min no ha pasado), si la hay.
  nowMeal: MealType | null
  times: MealTimes
}

// ¿Es esta puntual la «Ahora» del día? Pendiente, de hoy, con su hora + 90 min sin pasar y antes que la comida fija
// que toca (a la misma hora gana la fija).
export function extraIsNow(input: NowInput): boolean {
  const { extra, today, now, nowMeal, times } = input
  if (extra.date !== today || extra.people.some((person) => person.confirmedAt !== null)) return false
  const nowMinutes = now.getHours() * MINUTES_PER_HOUR + now.getMinutes()
  const start = minutesOf(extra.time)
  if (start + NOW_WINDOW_MIN <= nowMinutes) return false
  return nowMeal === null || start < minutesOf(mealTimeOf(times, nowMeal, today))
}

// La comida del plan con la hora más cercana a `time`: a quién se le «cuenta» lo escrito al estimar con la IA.
export function nearestMeal(time: string, date: string, times: MealTimes): MealType {
  const target = minutesOf(time)
  return MEAL_ORDER.reduce((best, meal) =>
    Math.abs(minutesOf(mealTimeOf(times, meal, date)) - target) < Math.abs(minutesOf(mealTimeOf(times, best, date)) - target) ? meal : best,
  )
}

// Los tamaños de la puntual (`large`) y los de «Fuera» (`heavy`) son los mismos tres.
export const toAwaySize = (size: ExtraSize): AwaySize => (size === 'large' ? 'heavy' : size)
export const fromAwaySize = (size: AwaySize): ExtraSize => (size === 'heavy' ? 'large' : size)

const DAY_FORMAT = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

// «Jueves 17 de diciembre»: el subtítulo del formulario.
export function formatExtraDay(date: string): string {
  if (!isValidISODate(date)) return ''
  const text = DAY_FORMAT.format(new Date(`${date}T00:00:00Z`)).replace(',', '')
  return `${text[0].toUpperCase()}${text.slice(1)}`
}

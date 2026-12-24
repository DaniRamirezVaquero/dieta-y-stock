import { offExtras } from '@/lib/planMargin'
import { formatDayShort, isoWeekday } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { WEEKDAY_LABEL, MEAL_LABEL, MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { kcalGap, longDate, missingText, STATE_LABEL } from '@/lib/readerView'
import type { ReaderDay, ReaderReport } from '@/lib/readerReport'

export const WEEKDAY_INITIAL = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const
export const dayInitial = (date: string): string => WEEKDAY_INITIAL[isoWeekday(date) - 1]
export const dayNumber = (date: string): number => Number(date.slice(8, 10))
// «Jueves 10 de diciembre».
export const dayTitle = (date: string): string => `${WEEKDAY_LABEL[isoWeekday(date)]} ${longDate(date)}`
// «Jue 10», sin el mes: para listas estrechas.
export const shortWeekday = (date: string): string => formatDayShort(date).split(' ').slice(0, 2).join(' ')

export const num = (value: number | null | undefined, digits = 1): string => (value === null || value === undefined ? '–' : formatDecimal(value, digits))
export const whole = (value: number | null | undefined): string => num(value === null || value === undefined ? value : Math.round(value), 0)

export const hasOffPlan = (day: ReaderDay): boolean => offExtras(day.extras).length > 0 || day.meals.some((meal) => meal.state === 'changed' || meal.state === 'out' || meal.state === 'skipped' || meal.state === 'free')

// El día que se enseña: el elegido; si no, el último con algo fuera del plan y, si no, el último.
export const selectedDay = (days: readonly ReaderDay[], wanted: string | null): ReaderDay | null =>
  days.find((day) => day.date === wanted) ?? [...days].reverse().find(hasOffPlan) ?? days.at(-1) ?? null

// Las comidas que aparecen en algún día, en orden.
export const mealsOf = (days: readonly ReaderDay[]): MealType[] => MEAL_ORDER.filter((meal) => days.some((day) => day.meals.some((item) => item.meal === meal)))

// Lo que oye un lector de pantalla al llegar a un día.
export function dayLabel(day: ReaderDay): string {
  const gap = kcalGap(day)
  const kcal = gap !== null && day.eaten ? `${whole(day.eaten.kcal)} kcal (${formatSigned(gap, 0)}), ${whole(day.eaten.protein)} g de proteína` : (missingText(day) ?? 'sin cifras')
  const meals = day.meals.map((meal) => `${MEAL_LABEL[meal.meal]} ${STATE_LABEL[meal.state].toLowerCase()}`)
  const extras = day.extras.map((extra) => `extra ${extra.name}`)
  return `${dayTitle(day.date)}: ${[kcal, ...meals, ...extras].join(', ')}`
}

export const lastMeasurementOn = (report: ReaderReport, date: string) => report.measurements.filter((item) => item.day === date).at(-1) ?? null

export const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1)

// Cómo quedó el día frente a su objetivo.
export function difference(day: ReaderDay): string | null {
  if (!day.complete) return `Día incompleto: ${lower(missingText(day) ?? 'faltan comidas por registrar')}, sin comparar con su objetivo`
  if (!day.eaten) return 'Sin cifras de este día'
  if (!day.target) return null
  const gap = Math.round(day.eaten.kcal - day.target.kcal)
  return gap === 0 ? 'Justo en su objetivo' : `${whole(Math.abs(gap))} kcal ${gap > 0 ? 'por encima' : 'por debajo'} de su objetivo`
}

export const offPlanLabel = (count: number): string => (count > 1 ? `Las ${count} fuera del plan` : 'Fuera del plan')

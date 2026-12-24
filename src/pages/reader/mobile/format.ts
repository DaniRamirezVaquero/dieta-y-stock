import { isoWeekday } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { WEEKDAY_LABEL, WEEKDAY_SHORT, type MealType } from '@/lib/dietLabels'
import { longDate } from '@/lib/readerView'

export const int = (value: number): string => formatDecimal(value, 0)
export const one = (value: number): string => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)
export const dayNumber = (iso: string): number => Number(iso.slice(8, 10))
// «Jue 10».
export const shortWeekday = (iso: string): string => `${WEEKDAY_SHORT[isoWeekday(iso)]} ${dayNumber(iso)}`
// La inicial del día; el miércoles es «X».
export const weekdayLetter = (iso: string): string => 'LMXJVSD'[isoWeekday(iso) - 1]
// «Jueves 10 de diciembre».
export const fullDay = (iso: string): string => `${WEEKDAY_LABEL[isoWeekday(iso)]} ${longDate(iso)}`
export const MEAL_SHORT: Record<MealType, string> = { breakfast: 'Des', mid_morning: 'Med', lunch: 'Alm', snack: 'Mer', dinner: 'Cen' }

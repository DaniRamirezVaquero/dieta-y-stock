import { isValidISODate, isoWeekday, mondayOf, todayISO } from '@/lib/dates'

// ?semana=YYYY-MM-DD solo vale si es un lunes; si no, la semana de hoy.
export function mondayFromParam(param: string | null): string {
  return param && isValidISODate(param) && isoWeekday(param) === 1 ? param : mondayOf(todayISO())
}

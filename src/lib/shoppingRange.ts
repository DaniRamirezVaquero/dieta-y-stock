import { addDays, daysBetween, mondayOf } from '@/lib/dates'
import type { RotationWeek } from '@/lib/dietLabels'
import { dietTimeline, rotationWeekOn, type DietSummary } from '@/lib/diets'

const DAYS_PER_WEEK = 7

export type ListScope = 'week' | 'diet'
export type ListRange = {
  // Lunes de cada semana de compra, ascendentes; el primero es la clave de la lista (list_week del grupo principal).
  mondays: string[]
  // Días que cubre la lista (de hoy o del lunes hasta `end`); [] si la semana ya pasó.
  dates: string[]
  end: string
  // Los dos alcances cubren días distintos: solo entonces se enseña el selector.
  canSpan: boolean
}

const maxDate = (a: string, b: string) => (a > b ? a : b)

// Fin de la vuelta de rotación de la dieta vigente desde `monday`, sin pasar de la víspera de la siguiente dieta.
// La semana de la lista se ve siempre entera. Sin dieta vigente, la propia semana.
export function dietListEnd(diets: DietSummary[], monday: string, today: string): string {
  const weekEnd = addDays(monday, DAYS_PER_WEEK - 1)
  // Una semana que ya pasó no tiene lista: no se mide desde hoy.
  if (today > weekEnd) return weekEnd
  const ref = maxDate(monday, today)
  const entry = dietTimeline(diets, ref).find((candidate) => candidate.status === 'current')
  if (!entry) return weekEnd
  const week = rotationWeekOn(entry.diet, ref)
  const end = addDays(mondayOf(ref), DAYS_PER_WEEK * (entry.diet.rotationWeeks - week + 1) - 1)
  const capped = entry.endsOn !== null && entry.endsOn < end ? entry.endsOn : end
  return maxDate(capped, weekEnd)
}

export function listRange(diets: DietSummary[], monday: string, today: string, scope: ListScope): ListRange {
  const weekEnd = addDays(monday, DAYS_PER_WEEK - 1)
  const dietEnd = dietListEnd(diets, monday, today)
  const end = scope === 'diet' ? dietEnd : weekEnd
  const start = maxDate(monday, today)
  const count = start > end ? 0 : daysBetween(start, end) + 1
  const weeks = Math.floor(daysBetween(monday, mondayOf(end)) / DAYS_PER_WEEK) + 1
  return {
    mondays: Array.from({ length: weeks }, (_, index) => addDays(monday, index * DAYS_PER_WEEK)),
    dates: Array.from({ length: count }, (_, index) => addDays(start, index)),
    end,
    canSpan: dietEnd > weekEnd,
  }
}

// Semana de rotación de la dieta vigente ese lunes (para «Compra de la semana N»); null sin dieta.
export function rotationWeekAt(diets: DietSummary[], monday: string): RotationWeek | null {
  const entry = dietTimeline(diets, monday).find((candidate) => candidate.status === 'current')
  return entry ? rotationWeekOn(entry.diet, monday) : null
}

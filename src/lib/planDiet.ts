import { addDays, daysBetween, mondayOf } from '@/lib/dates'
import type { RotationWeek } from '@/lib/dietLabels'
import { dietTimeline, rotationWeekOn, type DietSummary } from '@/lib/diets'

const DAYS_PER_WEEK = 7
// Con estos días o menos, y sin otra dieta importada, «Plan» ofrece importar la nueva.
export const DIET_ENDING_DAYS = 3

// La dieta vigente hoy. `endsOn`: la víspera de la siguiente o, sin ella, el final de su primera vuelta (la cuenta
// se reinicia al cambiar de semana). Pasado ese día la dieta sigue valiendo (`over`), pero ya toca la nueva.
export type CurrentDiet = {
  diet: DietSummary
  week: RotationWeek
  endsOn: string
  over: boolean
  // Días que quedan tras hoy; null si ya hay otra dieta importada o la vuelta acabó.
  daysLeft: number | null
}

export function cycleEnd(diet: DietSummary, date: string): string {
  const shift = diet.weekShifts.findLast((candidate) => candidate.fromMonday <= mondayOf(date))
  const from = shift ? shift.fromMonday : mondayOf(diet.startsOn)
  const weeks = Math.max(1, diet.rotationWeeks - (shift ? shift.week - 1 : 0))
  return addDays(from, weeks * DAYS_PER_WEEK - 1)
}

export function currentDiet(diets: DietSummary[], today: string): CurrentDiet | null {
  const entry = dietTimeline(diets, today).find((candidate) => candidate.status === 'current')
  if (!entry) return null
  const endsOn = entry.endsOn ?? cycleEnd(entry.diet, today)
  const over = endsOn < today
  return {
    diet: entry.diet,
    week: rotationWeekOn(entry.diet, today),
    endsOn,
    over,
    daysLeft: entry.endsOn !== null || over ? null : daysBetween(today, endsOn),
  }
}

export const needsNewDiet = (current: CurrentDiet): boolean =>
  current.over || (current.daysLeft !== null && current.daysLeft <= DIET_ENDING_DAYS)

// La que empezó (o empezará) más tarde.
export const latestDiet = <T extends DietSummary>(diets: T[]): T | null =>
  [...diets].sort((a, b) => a.startsOn.localeCompare(b.startsOn)).at(-1) ?? null

import { addDays, formatDayInline, formatDayLong } from '@/lib/dates'
import type { DietSummary } from '@/lib/diets'
import { rotationWeekOn } from '@/lib/diets'
import { rotates } from '@/lib/planRotation'
import type { PlanDay } from '@/lib/planResolve'

type Person = { userId: string; name: string }

// Lo que tiene de especial un día de la semana de Plan.
export type DayMarks = {
  // Nombres de quienes están fuera en alguna comida.
  away: string[]
  free: boolean
  noDiet: boolean
  // Alguna comida por turno con una opción distinta de la que tocaba.
  changed: boolean
}

export function dayMarks(day: PlanDay, people: Person[]): DayMarks {
  const away = people.filter((person) => day.meals.some((meal) => meal.awayUserIds.includes(person.userId))).map((person) => person.name)
  return {
    away,
    free: day.meals.some((meal) => meal.slot.isFree),
    noDiet: day.meals.length === 0,
    changed: day.meals.some(
      (meal) => rotates(meal.slot) && meal.option !== null && meal.defaultOption !== null && meal.option.id !== meal.defaultOption.id,
    ),
  }
}

export const hasMarks = (marks: DayMarks): boolean => marks.away.length > 0 || marks.free || marks.noDiet || marks.changed

const joinNames = (names: string[]) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`)

// «Ana fuera», «comida libre»…: lo que dice el día en claro, para `aria-label` y `title`.
export function marksText(marks: DayMarks): string[] {
  return [
    ...(marks.away.length > 0 ? [`${joinNames(marks.away)} fuera`] : []),
    ...(marks.free ? ['comida libre'] : []),
    ...(marks.noDiet ? ['sin dieta'] : []),
    ...(marks.changed ? ['cambiado respecto al turno'] : []),
  ]
}

export function dayLabel(day: PlanDay, people: Person[]): string {
  return [formatDayLong(day.date), ...marksText(dayMarks(day, people))].join(', ')
}

// El último día de la dieta, si se sabe que acaba: la última semana de su rotación (de dos o más semanas) y ninguna
// dieta posterior. `nextStart` undefined = no se sabe si hay otra.
export function dietEndsOn(diet: DietSummary, monday: string, nextStart: string | null | undefined): string | null {
  if (nextStart !== null || diet.rotationWeeks < 2) return null
  return rotationWeekOn(diet, monday) === diet.rotationWeeks ? addDays(monday, 6) : null
}

// «Dieta A · semana 1 de 2» (+ «acaba el domingo 21 dic» si toca).
export function dietVigencia(diet: DietSummary, monday: string, nextStart: string | null | undefined): string {
  const parts = [diet.name, `semana ${rotationWeekOn(diet, monday)} de ${diet.rotationWeeks}`]
  const ends = dietEndsOn(diet, monday, nextStart)
  if (ends) parts.push(`acaba el ${formatDayInline(ends)}`)
  return parts.join(' · ')
}

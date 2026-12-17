import { addDays, formatDayInline, formatDayLong } from '@/lib/dates'
import type { DietSummary } from '@/lib/diets'
import { rotationWeekOn } from '@/lib/diets'
import { rotates } from '@/lib/planRotation'
import { MEAL_LABEL, type MealType } from '@/lib/dietLabels'
import type { MealAnomaly } from '@/lib/planOptionInfo'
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

// «Dieta A · semana 1 de 2 · desde el 15 dic» (+ «acaba el domingo 21 dic» si toca).
export function dietVigencia(diet: DietSummary, monday: string, nextStart: string | null | undefined, shortDay: (iso: string) => string): string {
  const parts = [diet.name, `semana ${rotationWeekOn(diet, monday)} de ${diet.rotationWeeks}`, `desde el ${shortDay(diet.startsOn)}`]
  const ends = dietEndsOn(diet, monday, nextStart)
  if (ends) parts.push(`acaba el ${formatDayInline(ends)}`)
  return parts.join(' · ')
}

export type WeekCheckItem = {
  id: string
  text: string
  // Dónde se resuelve: esa comida de Plan o la importación de una dieta.
  to: { kind: 'meal'; date: string; meal: MealType } | { kind: 'import' }
}

type WeekCheckInput = {
  days: PlanDay[]
  diets: DietSummary[]
  monday: string
  nextDietStart: string | null | undefined
  today: string
  anomalies: MealAnomaly[]
}

// Lo que queda por decidir en la semana mirada. Solo decisiones reales y de hoy en adelante: comidas planificadas muy
// por debajo de lo que les toca, días sin dieta y una dieta que acaba sin otra detrás. Vacío = «Semana lista».
export function weekChecks({ days, diets, monday, nextDietStart, today, anomalies }: WeekCheckInput): WeekCheckItem[] {
  const items: WeekCheckItem[] = anomalies.map((anomaly) => ({
    id: `low-${anomaly.date}-${anomaly.meal}`,
    text: `${MEAL_LABEL[anomaly.meal].toLowerCase()} del ${formatDayInline(anomaly.date)} ${anomaly.text}`,
    to: { kind: 'meal', date: anomaly.date, meal: anomaly.meal },
  }))
  const noDiet = days.filter((day) => day.meals.length === 0 && day.date >= today)
  if (noDiet.length > 0) {
    items.push({
      id: 'no-diet',
      text: noDiet.length === 1 ? `${formatDayInline(noDiet[0].date)} sin dieta` : `${noDiet.length} días sin dieta`,
      to: { kind: 'import' },
    })
  }
  for (const [index, diet] of diets.entries()) {
    const ends = dietEndsOn(diet, monday, diets[index + 1]?.startsOn ?? nextDietStart)
    if (ends && ends >= today) {
      items.push({ id: `ends-${diet.id}`, text: `la dieta acaba el ${formatDayInline(ends)} y no hay otra después`, to: { kind: 'import' } })
    }
  }
  return items
}

// Issue 453: traer la comida de otro día de la semana al almuerzo o la cena. Lógica pura: dónde se ofrece, qué días
// salen en la hoja y qué se dice antes de guardar.
import { addDays, isoWeekday, mondayOf } from '@/lib/dates'
import { WEEKDAY_LABEL, WEEKDAY_SHORT, type MealType } from '@/lib/dietLabels'
import type { DietOption } from '@/lib/diets'
import type { Dish } from '@/lib/dishes'
import type { MealConfirmation } from '@/lib/mealLogs'
import { ownNameKey } from '@/lib/ownName'
import { optionHasDish, type PlanDay, type PlannedMeal } from '@/lib/planResolve'

export const BRINGABLE: readonly MealType[] = ['lunch', 'dinner']

// Para quién se puede traer (o deshacer): 'all' = la casa o solo quien mira; 'mine' = alguien la tiene ya apuntada y
// solo queda la de quien mira; null = no se ofrece.
export type BringScope = 'all' | 'mine' | null

export function bringScope(meal: PlannedMeal, today: string, userIds: string[], loggedIds: string[], viewerId: string | undefined): BringScope {
  if (!BRINGABLE.includes(meal.meal) || meal.slot.isFree || !meal.option) return null
  if (meal.date < today || mondayOf(meal.date) !== mondayOf(today)) return null
  if (userIds.length > 0 && userIds.every((id) => meal.awayUserIds.includes(id))) return null
  if (loggedIds.length === 0) return 'all'
  return viewerId && userIds.includes(viewerId) && !loggedIds.includes(viewerId) ? 'mine' : null
}

export type BringDay = {
  date: string
  // La opción de la casa de esa comida ese día; null = libre.
  option: DietOption | null
  // Solo en días pasados con algo apuntado: si alguien comió lo del plan.
  past: 'eaten' | 'skipped' | null
  // Por qué no se puede elegir.
  disabled: 'free' | 'same' | null
}

const sameDish = (a: DietOption, b: DietOption) =>
  a.id === b.id ||
  (ownNameKey(a.name) === ownNameKey(b.name) &&
    JSON.stringify(a.items.map((item) => [item.dishId, item.foodId, item.amount, item.unitName]).sort()) ===
      JSON.stringify(b.items.map((item) => [item.dishId, item.foodId, item.amount, item.unitName]).sort()))

// Los otros seis días de la semana que tienen esa comida en la dieta, de lunes a domingo.
export function bringDays(days: PlanDay[], target: PlannedMeal, today: string, confirmations: MealConfirmation[]): BringDay[] {
  return days.flatMap((day): BringDay[] => {
    if (day.date === target.date) return []
    const meal = day.meals.find((item) => item.meal === target.meal)
    if (!meal) return []
    const option = meal.slot.isFree ? null : meal.option
    const logs = confirmations.find((item) => item.date === day.date && item.meal === target.meal)?.logs.filter((log) => !log.auto) ?? []
    const past = day.date < today && logs.length > 0 ? (logs.some((log) => log.status === 'eaten' || log.status === 'adjusted') ? 'eaten' : 'skipped') : null
    const disabled = !option ? 'free' : target.option && sameDish(option, target.option) ? 'same' : null
    return [{ date: day.date, option, past, disabled }]
  })
}

// Viene marcado el último día pasado que no se comió; si no hay, ninguno.
export const defaultBringDay = (days: BringDay[]): string | null =>
  days.filter((day) => day.past === 'skipped' && !day.disabled).at(-1)?.date ?? null

// «lunes», «sábado».
export const weekdayName = (date: string): string => WEEKDAY_LABEL[isoWeekday(date)].toLowerCase()
// «Lun 28».
export const shortDayRow = (date: string): string => `${WEEKDAY_SHORT[isoWeekday(date)]} ${Number(date.slice(8))}`
export const broughtLabel = (date: string): string => `Del ${weekdayName(date)}`

// «Al almuerzo de hoy, viernes 1».
export function targetText(meal: MealType, date: string, today: string): string {
  const day = `${weekdayName(date)} ${Number(date.slice(8))}`
  const when = date === today ? `de hoy, ${day}` : date === addDays(today, 1) ? `de mañana, ${day}` : `del ${day}`
  return `${meal === 'lunch' ? 'Al almuerzo' : 'A la cena'} ${when}`
}

// «Hoy se come lo del jueves.» / «Dani come hoy lo del jueves.»
export function broughtNotice(date: string, today: string, from: string, personName: string | null): string {
  const when = date === today ? 'hoy' : date === addDays(today, 1) ? 'mañana' : `el ${weekdayName(date)}`
  const source = weekdayName(from)
  if (personName) return `${personName} come ${when} lo del ${source}.`
  return `${when.charAt(0).toUpperCase()}${when.slice(1)} se come lo del ${source}.`
}

type Person = { userId: string; name: string }
export type BringNote = { kind: 'info' | 'people' | 'batch'; text: string }

// Los avisos del pie de la hoja, solo los que apliquen. `userId` null = para toda la casa.
export function bringNotes(input: {
  target: PlannedMeal
  source: BringDay
  today: string
  userId: string | null
  people: Person[]
  batchDishId: string | undefined
  dishes: ReadonlyMap<string, Pick<Dish, 'name'>>
}): BringNote[] {
  const { target, source, today, userId, people, batchDishId, dishes } = input
  const option = source.option
  if (!option) return []
  const when = target.date === today ? 'hoy' : `el ${weekdayName(target.date)}`
  const notes: BringNote[] = []
  if (userId === null) {
    for (const person of people) {
      const own = target.personOptions[person.userId]
      if (own && own.id !== option.id) {
        notes.push({ kind: 'people', text: `${person.name} había elegido «${own.name}» para ${when}: también pasa a «${option.name}».` })
      }
    }
  } else {
    for (const person of people.filter((item) => item.userId !== userId)) {
      const current = target.personOptions[person.userId] ?? target.option
      if (current) notes.push({ kind: 'people', text: `${person.name} sigue con «${current.name}».` })
    }
  }
  const dish = batchDishId ? dishes.get(batchDishId) : undefined
  if (batchDishId && dish && !optionHasDish(option, batchDishId)) {
    const meal = `${target.meal === 'lunch' ? 'El almuerzo' : 'La cena'} de ${target.date === today ? 'hoy' : `el ${weekdayName(target.date)}`}`.replace('de el ', 'del ')
    const who = userId ? people.find((item) => item.userId === userId)?.name : null
    notes.push({
      kind: 'batch',
      text: who ? `${who} sale de la tanda de «${dish.name}».` : `${meal} sale de la tanda de «${dish.name}».`,
    })
  }
  notes.push({ kind: 'info', text: `El ${weekdayName(source.date)} se queda como está.` })
  return notes
}

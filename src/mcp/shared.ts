import type { DayPerson, DayView } from '@/lib/dayView'
import type { MealStatus } from '@/lib/mealLogs'
import type { Macros } from '@/lib/nutrition'
import type { Result } from '@/lib/result'

// De quién son los datos personales que salen: el dueño del token. Lo de la casa (stock, menú) va por `householdId`.
export type Owner = { userId: string; householdId: string }

export const NO_DATA = 'No se han podido leer los datos.'

// El motivo real va al registro de la función, no a quien pregunta.
export function dataOf<T>(result: Result<T>): T {
  if (result.error) throw new Error(result.error.message)
  return result.data
}

export const round = (value: number, decimals = 0): number => Number(value.toFixed(decimals))

export const macrosOut = (macros: Macros | null) =>
  macros && {
    kcal: round(macros.kcal),
    proteina_g: round(macros.protein),
    hidratos_g: round(macros.carbs),
    grasa_g: round(macros.fat),
  }

export const STATUS_TEXT: Record<MealStatus, string> = {
  eaten: 'comido según el plan',
  adjusted: 'comido con cambios',
  away: 'fuera de casa',
  skipped: 'saltada',
  unrecorded: 'sin registrar',
  other: 'comió otra cosa en casa',
  free: 'comida libre',
}

export function ownerIn(view: DayView, owner: Owner): DayPerson {
  const person = view.people.find((item) => item.member.userId === owner.userId)
  if (!person) throw new Error('El dueño del token no está en la casa')
  return person
}

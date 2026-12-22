import type { DayView } from '@/lib/dayView'
import { extraMealIntake, type ExtraMeal } from '@/lib/extraMeals'
import { freeMealIntake } from '@/lib/freeMealIntake'
import type { MealConfirmation } from '@/lib/mealLogs'
import { addMacros, ZERO_MACROS, type Macros } from '@/lib/nutrition'

// Mejora 96 (issue #112): el total del día no finge precisión. Qué parte de lo comido viene de estimaciones
// (fuera/libre por tamaños o con estimación escrita, puntual estimada, libre derivada sin registro) y cuántas
// comidas cerraron sin registrar, para enseñar «≥ x» y «~y kcal estimadas» en el resumen. La fuente ya se
// guarda en cada registro, sin migración; este mapeo es el que compartirá la fase 93 (issue #108).
export function estimatedEatenOn(
  view: Pick<DayView, 'menu' | 'people' | 'extraMeals'>,
  confirmations: MealConfirmation[],
  date: string,
  now: Date,
  userId: string,
): Macros | null {
  const fromLogs = confirmations.flatMap((confirmation) =>
    confirmation.logs.flatMap((log) =>
      log.userId === userId && log.macros && (log.status === 'away' || log.status === 'free' || log.estimate)
        ? [log.macros]
        : [],
    ),
  )
  const fromExtras = (view.extraMeals ?? []).flatMap((extra: ExtraMeal) =>
    extra.date !== date
      ? []
      : extra.people.flatMap((person) => {
          const macros = person.userId === userId && person.source === 'estimate' ? extraMealIntake(person) : null
          return macros ? [macros] : []
        }),
  )
  const free = freeMealIntake(view, confirmations, date, now, userId)
  const parts = [...fromLogs, ...fromExtras, ...(free ? [free] : [])]
  return parts.length === 0 ? null : parts.reduce(addMacros, ZERO_MACROS)
}

// Comidas del día cerradas sin registrar de esta persona: no suman en lo comido, así que el total es un mínimo.
export function unrecordedCount(confirmations: MealConfirmation[], userId: string): number {
  return confirmations.filter((item) => item.logs.some((log) => log.userId === userId && log.status === 'unrecorded')).length
}

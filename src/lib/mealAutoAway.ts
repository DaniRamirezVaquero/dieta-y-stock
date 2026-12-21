import { isNoPlanDay, type DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { intakeFor, plannedMealMacros } from '@/lib/mealIntake'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import { confirmStarted, hasLog, needsConfirmation } from '@/lib/pendingMeals'

type View = Pick<DayView, 'menu' | 'people' | 'confirmations'>

// Los registros que se dan por hechos solos en una comida: quien la hace fuera según el plan y no tiene registro real
// (que siempre manda). Salen como «Fuera» con estimación normal, igual que «Fuera» en rangeMeals, así que dayIntake
// los cuenta. En un día sin plan no se deriva nada (mejora 104): sin registro, la comida queda vacía.
function autoLogs(view: View, date: string, meal: MealType, now: Date): MealLog[] {
  return view.people
    .filter(
      (person) =>
        !isNoPlanDay(person, view.menu) &&
        person.awayMeals.includes(meal) &&
        confirmStarted(date, meal, now, person.mealTimes) &&
        !hasLog(view.confirmations, date, meal, person.member.userId),
    )
    .map((person) => ({
      userId: person.member.userId,
      status: 'away',
      awaySize: 'normal',
      macros: intakeFor('away', 'normal', plannedMealMacros(person, meal, person.menu)),
      auto: true,
    }))
}

// Las confirmaciones de `date` con los registros automáticos de quien ya está en su hora de confirmar esa comida: añadidos a la
// real de esa comida o, si nadie la ha confirmado, en una nueva marcada `auto`. Se derivan al leer: no existen en la
// base de datos.
export function withAutoAway(view: View, date: string, now: Date): MealConfirmation[] {
  // En un rango llegan las confirmaciones de todos los días: aquí solo las de `date`.
  const real = view.confirmations.filter((item) => item.date === date)
  const derived = new Map(
    view.menu
      .filter((entry) => needsConfirmation(entry))
      .map((entry) => [entry.meal, autoLogs(view, date, entry.meal, now)] as const)
      .filter(([, logs]) => logs.length > 0),
  )
  const completed = real.map((item) => {
    const logs = derived.get(item.meal)
    return logs ? { ...item, logs: [...item.logs, ...logs] } : item
  })
  const added = [...derived]
    .filter(([meal]) => !real.some((item) => item.meal === meal))
    .map(([meal, logs]): MealConfirmation => ({ date, meal, missing: [], logs, auto: true }))
  return [...completed, ...added]
}

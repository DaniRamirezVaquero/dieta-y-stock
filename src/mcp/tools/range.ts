import { addDays, isoWeekday } from '@/lib/dates'
import { MEAL_LABEL, WEEKDAY_LABEL } from '@/lib/dietLabels'
import { isNoPlanDay } from '@/lib/dayView'
import { plannedMealMacros } from '@/lib/mealIntake'
import { loadRange, type RangeLoad } from '@/lib/mealRangeLoad'
import { dataOf, macrosOut, ownerIn, type Owner } from '../shared'
import { logOf, logOut } from './log'

// Cada día recalcula las raciones: más días se acercarían al límite de CPU de la función.
export const RANGE_MAX_DAYS = 14

const datesFrom = (from: string, days: number) => Array.from({ length: days }, (_, index) => addDays(from, index))

// El menú de la casa día a día; si el dueño come otra opción, también la suya. De la otra persona no sale nada.
export function planOut(range: RangeLoad, owner: Owner) {
  return range.views.map(({ date, view }) => {
    const person = ownerIn(view, owner)
    // Día sin plan (mejora 104): sin plato ni macros planificados, como en «Hoy».
    const noPlan = isNoPlanDay(person, view.menu)
    return {
      fecha: date,
      dia: WEEKDAY_LABEL[isoWeekday(date)],
      dieta: view.dietLabel,
      ...(noPlan ? { dia_sin_plan: true } : {}),
      comidas: view.menu.map((entry) => {
        const mine = person.menu.find((item) => item.meal === entry.meal)
        if (noPlan && !entry.isFree) {
          return { comida: MEAL_LABEL[entry.meal], sin_plan: true, mis_macros: null }
        }
        return {
          comida: MEAL_LABEL[entry.meal],
          ...(entry.isFree ? { libre: true } : { plan_de_la_casa: entry.option?.name ?? 'Sin opción' }),
          ...(mine?.option && mine.option.id !== entry.option?.id ? { mi_plan: mine.option.name } : {}),
          ...(person.awayMeals.includes(entry.meal) ? { fuera_segun_el_plan: true } : {}),
          mis_macros: macrosOut(plannedMealMacros(person, entry.meal, person.menu)),
        }
      }),
      ...cookedOn(view, date),
    }
  })
}

// Las tandas que se cocinan ese día.
function cookedOn(view: RangeLoad['views'][number]['view'], date: string) {
  const dishes = view.batches
    .filter((batch) => batch.cookOn === date)
    .map((batch) => view.catalog.dishes.get(batch.dishId)?.name ?? 'plato borrado')
  return dishes.length > 0 ? { tandas_que_se_cocinan: [...new Set(dishes)] } : {}
}

// Lo confirmado por el dueño, de lo más reciente a lo más antiguo.
export function confirmationsOut(range: RangeLoad, owner: Owner) {
  return [...range.views].reverse().flatMap(({ date, view }) => {
    const person = ownerIn(view, owner)
    const noPlan = isNoPlanDay(person, view.menu)
    return person.menu.flatMap((entry) => {
      const log = logOf(range.confirmations, date, entry.meal, owner.userId)
      if (!log) return []
      const atePlan = log.status === 'eaten' || log.status === 'adjusted'
      const plan = entry.isFree ? 'Comida libre' : noPlan && !atePlan ? 'Sin plan' : (entry.option?.name ?? 'Sin opción')
      return [{ fecha: date, comida: MEAL_LABEL[entry.meal], plan, ...logOut(log, view.catalog) }]
    })
  })
}

export const readPlan = async (owner: Owner, from: string, days: number, now: Date) => ({
  dias: planOut(dataOf(await loadRange(owner.householdId, datesFrom(from, days), now)), owner),
})

export async function readConfirmations(owner: Owner, until: string, days: number, now: Date) {
  const from = addDays(until, 1 - days)
  const range = dataOf(await loadRange(owner.householdId, datesFrom(from, days), now))
  return { desde: from, hasta: until, confirmaciones: confirmationsOut(range, owner) }
}

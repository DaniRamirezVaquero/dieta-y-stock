import { isNoPlanDay, type DayPerson, type DayView } from '@/lib/dayView'
import { extraDayMacros } from '@/lib/extraMeals'
import { unmarkedShake } from '@/lib/mealAdditionsView'
import { plannedMealMacros } from '@/lib/mealIntake'
import type { MealConfirmation } from '@/lib/mealLogs'
import { addMacros, macrosOfGrams, scaleMacros, ZERO_MACROS, type Macros } from '@/lib/nutrition'

const subtractMacros = (a: Macros, b: Macros): Macros => addMacros(a, scaleMacros(b, -1))

// A un decimal: sin él, sumar y restar comidas deja la cifra a un lado u otro de ,5 y «plan N kcal» baila (issue 303).
const round1 = (value: number) => Math.round(value * 10 + 1e-6) / 10
const rounded = ({ kcal, protein, carbs, fat }: Macros): Macros => ({
  kcal: round1(kcal),
  protein: round1(protein),
  carbs: round1(carbs),
  fat: round1(fat),
})

// El plan del día entero: sus comidas, todo lo añadido a mano y, en las comidas libres o fuera de casa, que no tienen
// plan, su parte del objetivo.
function wholeDayPlan(person: DayPerson, menu: DayView['menu']): Macros {
  const noPortion = menu
    .filter((entry) => entry.isFree || person.awayMeals.includes(entry.meal))
    .map((entry) => plannedMealMacros(person, entry.meal, menu) ?? ZERO_MACROS)
  return [...Object.values(person.addedMacros), ...noPortion].reduce(addMacros, person.portions?.planned ?? ZERO_MACROS)
}

// Hasta dónde llegará el día si se come lo que queda del plan: el plan entero, cambiando cada comida con registro
// (real o derivado) por lo que se registró (sin macros, como «sin registrar», no cuenta nada), más el batido apuntado
// sin marcar, y las comidas puntuales del día (fase 48: confirmadas con lo real, pendientes con su macro guardado).
// Las libres y las de fuera sin registro cuentan como «normales», hayan llegado o no. En un día sin plan no hay
// previsión del plan (mejora 104): solo lo registrado, las puntuales y el batido sin marcar. No recalcula ninguna
// comida: lo no comido a mediodía no se traslada a la cena. Es la cifra de la barra y la de la previsión de los avisos.
export function projectedDay(
  view: Pick<DayView, 'menu' | 'catalog' | 'extraMeals'>,
  person: DayPerson,
  confirmations: MealConfirmation[],
  date: string,
): Macros {
  const { userId } = person.member
  const logged = confirmations
    .filter((confirmation) => confirmation.date === date)
    .flatMap((confirmation) => {
      const log = confirmation.logs.find((item) => item.userId === userId)
      return log ? [{ meal: confirmation.meal, eaten: log.macros ?? ZERO_MACROS }] : []
    })
  const projected = isNoPlanDay(person, view.menu)
    ? logged.reduce((sum, { eaten }) => addMacros(sum, eaten), ZERO_MACROS)
    : logged.reduce(
        (sum, { meal, eaten }) => addMacros(sum, subtractMacros(eaten, plannedMealMacros(person, meal, view.menu) ?? ZERO_MACROS)),
        wholeDayPlan(person, view.menu),
      )
  const extras = extraDayMacros(view.extraMeals, date, userId)
  const withExtras = extras ? addMacros(projected, extras) : projected
  const shake = unmarkedShake(person, confirmations, date)
  const food = shake ? view.catalog.foods.get(shake.foodId) : undefined
  return rounded(shake && food ? addMacros(withExtras, macrosOfGrams(food, shake.grams)) : withExtras)
}

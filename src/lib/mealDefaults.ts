import { shakeReplaces } from '@/lib/dayPortions'
import type { DayPerson, DayView } from '@/lib/dayView'
import { eatingAtHome } from '@/lib/dayView'
import { shakeGramsIn, shakeLogged, shakeAdditionOf } from '@/lib/mealAdditionsView'
import { needsConfirmation } from '@/lib/pendingMeals'
import { confirmationConsumption } from '@/lib/mealConfirm'
import { consumptionProposal } from '@/lib/mealConsumption'
import { intakeFor, plannedMealMacros } from '@/lib/mealIntake'
import type { BatchContext } from '@/lib/mealBatch'
import type { MealType } from '@/lib/dietLabels'
import type { ConsumptionLine, CookedLeftovers, MealLog } from '@/lib/mealLogs'
import { macrosOfGrams, subtractMacros, type Macros } from '@/lib/nutrition'

export type DefaultMeal = {
  date: string
  meal: MealType
  logs: MealLog[]
  lines: ConsumptionLine[]
  cooked: CookedLeftovers | null
  basis: string[]
}

// El batido nunca se apunta solo (fase 46): solo cuenta si la persona lo marca. Sus macros salen de lo planificado.
function withoutShake(view: DayView, person: DayPerson, meal: MealType, planned: Macros | null): Macros | null {
  const shake = shakeGramsIn(person, meal)
  const food = shake ? view.catalog.foods.get(shake.foodId) : undefined
  if (!planned || !shake || !food) return planned
  const rest = subtractMacros(planned, macrosOfGrams(food, shake.grams))
  // El redondeo no puede dejar un macro en negativo: meal_defaults no lo admite.
  return {
    kcal: Math.max(0, rest.kcal),
    protein: Math.max(0, rest.protein),
    carbs: Math.max(0, rest.carbs),
    fat: Math.max(0, rest.fat),
  }
}

// Si el batido es toda la comida y aún no consta tomado, no hay nada que apuntar solo: queda pendiente. Vale para la
// comida sustituida por el batido y para la creada por él (mejora 103), que también es solo el batido.
function waitsForShake(view: DayView, person: DayPerson, meal: MealType, date: string): boolean {
  const { profile } = person
  const onlyShake = (profile && shakeReplaces(profile, meal, shakeAdditionOf(person))) || person.portions?.meals[meal]?.replacedByShake
  if (!profile?.shakeEnabled || !onlyShake || !shakeGramsIn(person, meal)) return false
  return !shakeLogged(person, view.confirmations.filter((confirmation) => confirmation.date === date))
}

export function mealDefaults({
  view,
  date,
  batches,
}: {
  view: DayView
  date: string
  batches: Map<MealType, BatchContext | null>
}): DefaultMeal[] {
  return view.menu.flatMap((entry): DefaultMeal[] => {
    const { meal } = entry
    if (!needsConfirmation(entry)) return []

    const real = view.confirmations
      .filter((confirmation) => confirmation.date === date && confirmation.meal === meal)
      .flatMap((confirmation) => confirmation.logs)
      .filter((log) => !log.auto)
    const logged = new Set(real.map((log) => log.userId))
    const eaters = view.people
      // En la comida creada por el batido solo come quien tiene el batido ahí; la otra persona no tiene esa comida.
      .filter((person) => !entry.shakeCreated || person.portions?.shake?.meal === meal)
      .filter((person) => !logged.has(person.member.userId) && !person.awayMeals.includes(meal))
      .filter((person) => !waitsForShake(view, person, meal, date))
      .map((person) => person.member.userId)
    if (eaters.length === 0) return []

    const started = real.some((log) => log.fromPot)
    const batch = batches.get(meal) ?? null
    const full = consumptionProposal({ meal, view, eaters, stock: view.stock, batch, date, started })
    const proposal = { ...full, lines: full.lines.filter((line) => line.role !== 'shake') }
    const consumption = confirmationConsumption({
      proposal,
      plan: proposal.lines.map((line) => ({ line, value: line.quantity })),
      others: [],
      catalog: view.catalog,
      place: proposal.batch?.suggested ?? 'fridge',
      started,
    })
    const logs = eaters.map((userId): MealLog => {
      const person = view.people.find((candidate) => candidate.member.userId === userId)!
      const atHome = eatingAtHome(view, person, meal)
      const planned = withoutShake(view, atHome, meal, plannedMealMacros(atHome, meal, person.menu))
      return {
        userId,
        status: 'eaten',
        awaySize: null,
        macros: intakeFor('eaten', null, planned),
        ...(consumption.fromPot.has(userId) ? { fromPot: true } : {}),
      }
    })

    return [{ date, meal, logs, lines: consumption.lines, cooked: consumption.cooked, basis: real.map((log) => log.userId) }]
  })
}

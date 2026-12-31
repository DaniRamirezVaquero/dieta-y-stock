import { findOption } from '@/lib/dietOptions'
import { isoWeekday } from '@/lib/dates'
import type { Dish } from '@/lib/dishes'
import { MEAL_LABEL, MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { rotationWeekOn, type Diet, type DietOption, type DietSlot, type DietSummary } from '@/lib/diets'
import { rotationOption } from '@/lib/planRotation'
import type { PersonChoice, PlanChoice } from '@/lib/planResolve'

export type MenuEntry = {
  meal: MealType
  diet: DietSummary
  slot: DietSlot
  option: DietOption | null
  isFree: boolean
  // Mejora 103: la dieta no traía esta comida y la ha creado el batido de alguien; no es un bloque de la dieta.
  shakeCreated?: boolean
  // Issue 244: los platos tal como los come quien no come algo (foodExclusions.ts); solo los que cambian.
  dishes?: ReadonlyMap<string, Dish>
}
// Qué opción del bloque se come ese día.
export type PickOption = (slot: DietSlot, diet: DietSummary) => DietOption | null

export const firstOption: PickOption = (slot) => slot.options[0] ?? null

// La opción elegida en el plan para esa fecha; sin elección, o si ya no es de este bloque, la del turno.
export function plannedOption(choices: PlanChoice[], date: string): PickOption {
  return (slot, diet) => {
    const choice = choices.find((item) => item.date === date && item.meal === slot.meal)
    return findOption(slot.options, choice?.optionId) ?? rotationOption(slot, diet.startsOn, date)
  }
}

// El menú de una persona: donde ha elegido otra opción del mismo bloque, la suya; en el resto, la de la casa.
export function personMenu(menu: MenuEntry[], personChoices: PersonChoice[], date: string, userId: string): MenuEntry[] {
  return menu.map((entry) => {
    if (entry.option === null) return entry
    const choice = personChoices.find((item) => item.date === date && item.meal === entry.meal && item.userId === userId)
    const own = findOption(entry.slot.options, choice?.optionId)
    return own ? { ...entry, option: own } : entry
  })
}

const mealIndex = (meal: MealType) => MEAL_ORDER.indexOf(meal)

// La dieta vigente en esa comida: la última que ha empezado. La que empieza ese día solo cubre
// desde su primera comida, así el almuerzo del lunes puede ser de la dieta anterior.
export function dietForMeal<T extends DietSummary>(diets: T[], date: string, meal: MealType): T | null {
  const started = diets
    .filter(
      (diet) => diet.startsOn < date || (diet.startsOn === date && mealIndex(meal) >= mealIndex(diet.firstMeal)),
    )
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
  return started.at(-1) ?? null
}

// El bloque del día concreto manda sobre el de «todos los días».
export function slotFor(diet: Diet, date: string, meal: MealType): DietSlot | null {
  const week = rotationWeekOn(diet, date)
  const weekday = isoWeekday(date)
  const ofMeal = diet.slots.filter((slot) => slot.meal === meal)
  return (
    ofMeal.find((slot) => slot.week === week && slot.weekday === weekday) ??
    ofMeal.find((slot) => slot.week === null) ??
    null
  )
}

// Las comidas del día con su dieta, bloque y opción elegida; las que no tienen bloque no aparecen.
export function buildDayMenu(
  dietsById: Map<string, Diet>,
  summaries: DietSummary[],
  date: string,
  pickOption: PickOption = firstOption,
): MenuEntry[] {
  return MEAL_ORDER.flatMap((meal): MenuEntry[] => {
    const summary = dietForMeal(summaries, date, meal)
    const diet = summary ? dietsById.get(summary.id) : undefined
    const slot = summary && diet ? slotFor(diet, date, meal) : null
    if (!summary || !slot) return []
    return [{ meal, diet: summary, slot, option: slot.isFree ? null : pickOption(slot, summary), isFree: slot.isFree }]
  })
}

// Issue 302: comidas con algo apuntado ese día que ninguna dieta vigente tiene ya (cambió la vigencia o se borró la
// dieta). Lo derivado de un «fuera» del plan no cuenta: no es un registro.
export function recordedMeals(
  menu: MenuEntry[],
  confirmations: { date: string; meal: MealType; logs: { userId: string; auto?: true }[] }[],
  date: string,
  userIds: string[],
): MealType[] {
  return MEAL_ORDER.filter(
    (meal) =>
      !menu.some((entry) => entry.meal === meal) &&
      confirmations.some(
        (item) => item.date === date && item.meal === meal && item.logs.some((log) => !log.auto && userIds.includes(log.userId)),
      ),
  )
}

// La entrada con la que se corrige una de esas comidas: sin plato ni dieta, solo para decir qué fue de verdad.
export function recordedEntry(date: string, meal: MealType): MenuEntry {
  const option = { id: 'recorded', name: MEAL_LABEL[meal], description: null, selected: true, own: false, itemGroups: [], items: [] }
  const diet: DietSummary = { id: '', name: '', startsOn: date, firstMeal: 'breakfast', rotationWeeks: 1, weekShifts: [] }
  const slot = { id: `recorded-${meal}`, meal, week: null, weekday: null, isFree: false, options: [option], allOptions: [option] }
  return { meal, diet, slot, option, isFree: false }
}

// Las dietas (1 o 2) de las que hay que cargar el detalle ese día.
export function dietIdsForDay(summaries: DietSummary[], date: string): string[] {
  const ids = MEAL_ORDER.flatMap((meal) => dietForMeal(summaries, date, meal)?.id ?? [])
  return [...new Set(ids)]
}

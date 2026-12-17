import type { Catalog, ShakePortion } from '@/lib/dayPortions'
import type { DayPerson } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { MealAddition } from '@/lib/mealAdditions'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import { addMacros, macrosOfGrams, ZERO_MACROS, type Macros } from '@/lib/nutrition'

export type AddedMacros = Partial<Record<MealType, Macros>>

export const additionsOf = (person: Pick<DayPerson, 'additions'>, meal: MealType): MealAddition[] =>
  person.additions.filter((addition) => addition.meal === meal)

export const shakeAdditionOf = (person: Pick<DayPerson, 'additions'>): MealAddition | null =>
  person.additions.find((addition) => addition.kind === 'shake') ?? null

// Un batido añadido en la comida del comodín no suma otro: su dosis total sustituye a la del motor (decisión 6).
export const replacesShake = (addition: MealAddition, shake: Pick<ShakePortion, 'meal'> | null): boolean =>
  addition.kind === 'shake' && shake !== null && shake.meal === addition.meal

// Los gramos del batido de esa comida: los de lo añadido si sustituye al comodín, si no los del comodín.
export function shakeGramsIn(
  person: Pick<DayPerson, 'additions' | 'portions'>,
  meal: MealType,
): { foodId: string; grams: number } | null {
  const shake = person.portions?.shake ?? null
  const added = shakeAdditionOf(person)
  if (added && added.meal === meal) return { foodId: added.foodId, grams: added.grams }
  return shake && shake.meal === meal ? { foodId: shake.foodId, grams: shake.grams } : null
}

// Los macros de lo añadido en cada comida (lo que sustituye al comodín solo suma la diferencia). Se calcula al armar el
// día y cuelga de `DayPerson.addedMacros`: así lo heredan `plannedMealMacros`, la confirmación y la automática.
export function addedMacrosByMeal(additions: MealAddition[], shake: ShakePortion | null, catalog: Catalog): AddedMacros {
  const byMeal: AddedMacros = {}
  for (const addition of additions) {
    const food = catalog.foods.get(addition.foodId)
    if (!food) continue
    const grams = replacesShake(addition, shake) && shake ? addition.grams - shake.grams : addition.grams
    byMeal[addition.meal] = addMacros(byMeal[addition.meal] ?? ZERO_MACROS, macrosOfGrams(food, grams))
  }
  return byMeal
}

// ¿Hay un batido ya confirmado hoy? Línea `shake:` de un registro o añadido de la whey de la persona.
export function shakeLogged(person: DayPerson, confirmations: MealConfirmation[]): boolean {
  const userId = person.member.userId
  const wheyId = person.profile?.shakeFoodId ?? null
  return confirmations.some((confirmation) =>
    confirmation.logs.some(
      (log) =>
        log.userId === userId &&
        // Una comida saltada no se tomó nada, aunque su registro guarde la línea del batido (bug 67).
        log.status !== 'skipped' &&
        (Object.entries(log.detail?.lines ?? {}).some(
          ([key, grams]) => key.startsWith('shake:') && key.endsWith(`:${userId}`) && grams > 0,
        ) ||
          (wheyId !== null && (log.detail?.added ?? []).some((item) => item.userId === userId && item.foodId === wheyId && item.grams > 0))),
    ),
  )
}

// El batido es uno al día: si consta tomado en otra comida de la fecha, en esta ya no se propone ni se enseña.
export const shakeTakenElsewhere = (person: DayPerson, confirmations: MealConfirmation[], date: string, meal: MealType): boolean =>
  shakeLogged(
    person,
    confirmations.filter((confirmation) => confirmation.date === date && confirmation.meal !== meal),
  )

// La línea del batido en la propuesta de salida y en `detail.lines`.
export const shakeLineKey = (foodId: string, userId: string) => `shake:${foodId}:${userId}`

// Lo que se comió de lo añadido al plan (alimentos; el batido va aparte). Al confirmar solo se guarda su línea si se
// cambió la cantidad (0 = quitado): sin ella, y también en la automática, se comió lo añadido.
export function eatenAdditions(
  person: Pick<DayPerson, 'additions'>,
  meal: MealType,
  log: MealLog,
): { key: string; foodId: string; grams: number }[] {
  if (log.status !== 'eaten' && log.status !== 'adjusted') return []
  return additionsOf(person, meal)
    .filter((addition) => addition.kind === 'protein')
    .map(({ id, foodId, grams }) => ({
      key: `plan:${id}`,
      foodId,
      grams: log.detail?.lines[`added:${foodId}:${log.userId}`] ?? grams,
    }))
    .filter((item) => item.grams > 0)
}

// ¿Se apuntó esa comida dejando el batido fuera? La automática nunca lo apunta (fase 46) y al confirmar a mano queda a 0
// si se quita. Un registro antiguo sin la línea no dice nada: entonces se apuntaba con la comida.
export const leftShakeOut = (log: MealLog, foodId: string): boolean =>
  (log.status === 'eaten' || log.status === 'adjusted') &&
  (log.autoConfirmed === true || log.detail?.lines[shakeLineKey(foodId, log.userId)] === 0)

// El batido del día que se quedó sin marcar: su comida se apuntó sin él y no consta tomado en ningún registro de la fecha.
export function unmarkedShake(
  person: DayPerson,
  confirmations: MealConfirmation[],
  date: string,
): { meal: MealType; foodId: string; grams: number } | null {
  const meal = shakeAdditionOf(person)?.meal ?? person.portions?.shake?.meal
  const shake = meal ? shakeGramsIn(person, meal) : null
  if (!meal || !shake) return null
  const onDate = confirmations.filter((confirmation) => confirmation.date === date)
  const without = onDate.some(
    (confirmation) =>
      confirmation.meal === meal &&
      confirmation.logs.some((log) => log.userId === person.member.userId && leftShakeOut(log, shake.foodId)),
  )
  return without && !shakeLogged(person, onDate) ? { meal, ...shake } : null
}

// ¿Esa persona ya tiene batido hoy? El del comodín, uno añadido o uno ya confirmado.
export const hasShakeOn = (person: DayPerson, confirmations: MealConfirmation[]): boolean =>
  person.portions?.shake != null || shakeAdditionOf(person) !== null || shakeLogged(person, confirmations)

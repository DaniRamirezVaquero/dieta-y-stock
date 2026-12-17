import type { MealType } from '@/lib/dietLabels'
import type { DietOption } from '@/lib/diets'
import type { ChoiceChange } from '@/lib/planBatches'
import type { PersonChoiceChange } from '@/lib/plan'
import { optionHasDish, type BatchMeal, type CookingBatch } from '@/lib/planResolve'

export type MealSwitchInput = {
  date: string
  meal: MealType
  picked: DietOption
  // La de la casa ese día (elegida o del turno) y la del turno (sin elección).
  houseOption: DietOption
  defaultOption: DietOption | null
  // true en «Mi día» de una casa de dos o más: cambia solo lo de `userId`.
  perPerson: boolean
  userId: string
  batches: CookingBatch[]
}
export type MealSwitch =
  | { kind: 'house'; change: ChoiceChange; dropped: BatchMeal[] }
  | { kind: 'person'; change: PersonChoiceChange }

// Qué guarda «Cambiar desayuno»: la elección de la casa (null si vuelve al turno; sale de la tanda si la nueva no lleva
// su plato) o la de la persona (null si vuelve a la de la casa).
export function mealSwitch(input: MealSwitchInput): MealSwitch {
  if (input.perPerson) {
    return {
      kind: 'person',
      change: {
        date: input.date,
        meal: input.meal,
        userId: input.userId,
        optionId: input.picked.id === input.houseOption.id ? null : input.picked.id,
      },
    }
  }

  const change: ChoiceChange = {
    date: input.date,
    meal: input.meal,
    optionId: input.picked.id === input.defaultOption?.id ? null : input.picked.id,
  }
  const dropped = input.batches
    .filter((batch) => batch.meals.some((meal) => meal.date === input.date && meal.meal === input.meal))
    .filter((batch) => !optionHasDish(input.picked, batch.dishId))
    .map(() => ({ date: input.date, meal: input.meal }))

  return { kind: 'house', change, dropped }
}

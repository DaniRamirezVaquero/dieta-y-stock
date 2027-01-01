import type { Food } from '@/lib/foods'
import type { IngredientRole } from '@/lib/catalogLabels'
import { PERSON_MAX_GRAMS } from '@/lib/amountLimits'
import { gramsOf, macrosOfGrams } from '@/lib/nutrition'

export type SwapMacro = 'carbs' | 'protein' | 'kcal'

export function swapMacro(role: IngredientRole | 'line'): SwapMacro {
  if (role === 'main_carb') return 'carbs'
  if (role === 'main_protein') return 'protein'
  return 'kcal'
}

export const portionUnitOf = (food: Food) =>
  food.portionUnitId === null ? undefined : food.units.find((unit) => unit.id === food.portionUnitId)

export function equivalentGrams({ from, grams, to, macro }: {
  from: Food
  grams: number
  to: Food
  macro: SwapMacro
}): number | null {
  if (grams <= 0 || to[macro] <= 0) return null
  const target = macrosOfGrams(from, grams)[macro]
  const raw = gramsOf(target * 100 / to[macro], null)
  // Lo que se cuenta por unidades entra en unidades enteras de ración, al menos una (issue 303).
  const unit = portionUnitOf(to)
  if (unit) return Math.min(PERSON_MAX_GRAMS, Math.round(Math.max(1, Math.round(raw / unit.grams)) * unit.grams * 100) / 100)
  const step = to.portionStepG !== null && to.portionStepG > 0 ? to.portionStepG : 5
  return Math.min(PERSON_MAX_GRAMS, Math.max(step, Math.round(raw / step) * step))
}

export function compensation({ planned, eaten, from, to, macro }: {
  planned: number
  eaten: number
  from: Food
  to: Food
  macro: SwapMacro
}): number | null {
  const remaining = planned - eaten
  if (remaining <= 0) return null
  return equivalentGrams({ from, grams: remaining, to, macro })
}

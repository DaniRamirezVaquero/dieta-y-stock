import type { Food } from '@/lib/foods'
import { macrosOfGrams } from '@/lib/nutrition'
import type { Profile } from '@/lib/profiles'

// Proteína por toma: 20–40 g (International Society of Sports Nutrition, 2017).
export const SHAKE_PROTEIN_MIN_G = 20
export const SHAKE_PROTEIN_MAX_G = 40
// Si falta menos proteína que esto, no merece la pena un batido.
export const SHAKE_NEEDED_G = 10
// Con menos proteína sin cubrir que esto, el batido ya vale y no hace falta uno mayor.
export const SHAKE_COVERED_G = 5
// Polvo mínimo de un batido que acompaña a la comida (issue 364): de rescate no hay suelo de 20 g de proteína.
const MIN_POWDER_G = 10
const STEP_G = 5
// Tope por si el alimento elegido apenas tiene proteína: un batido de más de medio kilo no tiene sentido.
const MAX_SHAKE_G = 500
const PER_GRAMS = 100

export type ShakeDose = { foodId: string; grams: number; protein: number }

// Los batidos posibles, de menor a mayor, en gramos de polvo de 5 en 5. El mínimo se redondea al más cercano y el
// máximo hacia abajo, para no pasar nunca de SHAKE_PROTEIN_MAX_G.
export function shakeDoses(profile: Profile, food: Food | undefined): ShakeDose[] {
  if (!profile.shakeEnabled || !food || food.protein <= 0) return []
  const stepsFor = (protein: number) => (protein * PER_GRAMS) / food.protein / STEP_G
  const maxSteps = MAX_SHAKE_G / STEP_G
  const first = Math.min(maxSteps, Math.max(1, Math.round(stepsFor(SHAKE_PROTEIN_MIN_G))))
  const last = Math.min(maxSteps, Math.max(first, Math.floor(stepsFor(SHAKE_PROTEIN_MAX_G))))
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const grams = (first + index) * STEP_G
    return { foodId: food.id, grams, protein: macrosOfGrams(food, grams).protein }
  })
}

// El menor batido que cubre lo que falta; si ninguno llega, el máximo.
export function shakeDoseFor(profile: Profile, food: Food | undefined, neededG: number): ShakeDose | null {
  const doses = shakeDoses(profile, food)
  return doses.find((dose) => dose.protein >= neededG) ?? doses.at(-1) ?? null
}

// Issue 364: el batido que acompaña a la comida se ajusta a lo que falta, al múltiplo de 5 g de polvo más cercano, sin
// bajar de 10 g de polvo ni pasar del máximo de proteína por toma.
export function addShakeDose(profile: Profile, food: Food | undefined, neededG: number): ShakeDose | null {
  if (!profile.shakeEnabled || !food || food.protein <= 0) return null
  const stepsFor = (protein: number) => (protein * PER_GRAMS) / food.protein / STEP_G
  const minSteps = MIN_POWDER_G / STEP_G
  const maxSteps = Math.max(minSteps, Math.min(MAX_SHAKE_G / STEP_G, Math.floor(stepsFor(SHAKE_PROTEIN_MAX_G))))
  const grams = Math.min(maxSteps, Math.max(minSteps, Math.round(stepsFor(neededG)))) * STEP_G
  return { foodId: food.id, grams, protein: macrosOfGrams(food, grams).protein }
}

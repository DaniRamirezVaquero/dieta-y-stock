import type { FoodCategory } from '@/lib/catalogLabels'

// Paso práctico por defecto según el tipo de alimento (gramos).
export const DEFAULT_STEP_G: Record<FoodCategory, number> = { protein: 25, carb: 10, other: 10 }
// Si el paso del alimento se aleja demasiado del valor calculado, se afina a este paso.
export const FINE_STEP_G = 5
// Diferencia máxima, en tanto por uno del valor calculado, que se admite al redondear al paso.
export const PORTION_TOLERANCE = 0.1

export type RoundInput = {
  stepG: number
  // Gramos de la unidad de ración (huevo, lata…); null = redondear a gramos.
  unitGrams: number | null
  min: number
  max: number
}
export type RoundedPortion = { grams: number; units: number | null }

const roundTo = (value: number, step: number) => Math.round(value / step) * step

// Unidades enteras (mínimo 1) dentro del rango, si el rango deja alguna posible.
function roundUnits(raw: number, unitGrams: number, min: number, max: number): RoundedPortion {
  const lowest = Math.max(1, Math.ceil(min / unitGrams))
  const highest = Math.floor(max / unitGrams)
  const rounded = Math.max(1, Math.round(raw / unitGrams))
  const units = highest >= lowest ? Math.min(Math.max(rounded, lowest), highest) : rounded
  return { grams: units * unitGrams, units }
}

// Múltiplo del paso más cercano dentro del rango; si el rango no contiene ninguno, el borde (a 5 g si cabe).
function fitToRange(value: number, step: number, min: number, max: number): number {
  if (value >= min && value <= max) return value
  const lowest = Math.ceil(min / step) * step
  const highest = Math.floor(max / step) * step
  if (lowest <= highest) return Math.min(Math.max(value, lowest), highest)
  const edge = Math.min(Math.max(value, min), max)
  return Math.min(Math.max(roundTo(edge, FINE_STEP_G), min), max)
}

// Redondea lo calculado a una ración práctica (nunca 0 si había algo que comer).
export function roundPortion(raw: number, { stepG, unitGrams, min, max }: RoundInput): RoundedPortion {
  if (raw <= 0) return { grams: 0, units: unitGrams === null ? null : 0 }
  if (unitGrams !== null) return roundUnits(raw, unitGrams, min, max)

  const coarse = roundTo(raw, stepG)
  const step = Math.abs(coarse - raw) > PORTION_TOLERANCE * raw ? FINE_STEP_G : stepG
  const rounded = Math.max(roundTo(raw, step), FINE_STEP_G)
  return { grams: fitToRange(rounded, step, min, max), units: null }
}

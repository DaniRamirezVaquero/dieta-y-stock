export type Macros = { kcal: number; protein: number; carbs: number; fat: number }

const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const
const KCAL_TOLERANCE = 0.2
// Por debajo de este valor la diferencia relativa no significa nada (verduras, café).
const KCAL_MIN_CHECK = 20

// '12,5' → 12.5; '' o texto no numérico → null.
export function parseDecimal(text: string): number | null {
  const clean = text.trim().replace(',', '.')
  if (clean === '' || !/^\d*\.?\d+$|^\d+\.$/.test(clean)) return null
  return Number(clean)
}

export function formatNumber(value: number, maxDecimals = 1): string {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: maxDecimals, useGrouping: false }).format(value)
}

export function kcalFromMacros(macros: Omit<Macros, 'kcal'>): number {
  return Math.round(
    macros.protein * KCAL_PER_G.protein + macros.carbs * KCAL_PER_G.carbs + macros.fat * KCAL_PER_G.fat,
  )
}

export function kcalMismatch(macros: Macros): boolean {
  const calculated = kcalFromMacros(macros)
  if (Math.max(macros.kcal, calculated) < KCAL_MIN_CHECK) return false
  return Math.abs(macros.kcal - calculated) > KCAL_TOLERANCE * Math.max(macros.kcal, calculated)
}

// unitGrams null = la cantidad ya está en gramos.
export function gramsOf(amount: number, unitGrams: number | null): number {
  return unitGrams === null ? amount : amount * unitGrams
}

export const ZERO_MACROS: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 }

export const addMacros = (a: Macros, b: Macros): Macros => ({
  kcal: a.kcal + b.kcal,
  protein: a.protein + b.protein,
  carbs: a.carbs + b.carbs,
  fat: a.fat + b.fat,
})

// Resta campo a campo con mínimo 0: lo que ya está cubierto no deja un objetivo negativo.
export const subtractMacros = (a: Macros, b: Macros): Macros => ({
  kcal: Math.max(0, a.kcal - b.kcal),
  protein: Math.max(0, a.protein - b.protein),
  carbs: Math.max(0, a.carbs - b.carbs),
  fat: Math.max(0, a.fat - b.fat),
})

export const scaleMacros = (macros: Macros, factor: number): Macros => ({
  kcal: macros.kcal * factor,
  protein: macros.protein * factor,
  carbs: macros.carbs * factor,
  fat: macros.fat * factor,
})

const GRAMS_PER_SERVING_BASE = 100

// Macros de `grams` gramos de un alimento (los valores del alimento son por 100 g).
export function macrosOfGrams(food: Macros, grams: number): Macros {
  return scaleMacros(food, grams / GRAMS_PER_SERVING_BASE)
}

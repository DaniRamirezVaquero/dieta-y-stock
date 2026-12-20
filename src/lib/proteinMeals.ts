import type { MealType } from '@/lib/dietLabels'

// Mejora 100: comidas que cuentan para el contador de proteína (la media mañana queda fuera).
export const PROTEIN_MEALS: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner']

// Umbral por tipo de comida (decisión 2026-12-21): 0,4 g/kg presupone cuatro
// comidas iguales; en la práctica desayuno y merienda son ligeras (medianas
// reales de 18–19 g frente a 55 g en almuerzo y cena) y la respuesta muscular
// en jóvenes se satura sobre 0,25 g/kg, así que las ligeras van a 0,25.
export const PROTEIN_G_PER_KG: Partial<Record<MealType, number>> = {
  breakfast: 0.25,
  lunch: 0.4,
  snack: 0.25,
  dinner: 0.4,
}

// 0 = sin punto, 0.5 = media pelotita (llega a la mitad del umbral), 1 = punto entero.
export type ProteinDot = 0 | 0.5 | 1

// Sin peso no hay umbral y no se inventa (null).
export function proteinMealDots(
  proteinByMeal: Partial<Record<MealType, number | null>>,
  weightKg: number | null | undefined,
): ProteinDot[] | null {
  if (!weightKg || !Number.isFinite(weightKg) || weightKg <= 0) return null
  return PROTEIN_MEALS.map((meal) => {
    const protein = proteinByMeal[meal]
    if (protein === null || protein === undefined) return 0
    const threshold = (PROTEIN_G_PER_KG[meal] ?? 0.4) * weightKg
    if (protein >= threshold) return 1
    if (protein >= threshold / 2) return 0.5
    return 0
  })
}

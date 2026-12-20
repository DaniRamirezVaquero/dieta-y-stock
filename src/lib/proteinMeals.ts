import type { MealType } from '@/lib/dietLabels'

// Mejora 100: comidas que cuentan para el contador de proteína (la media mañana queda fuera).
export const PROTEIN_MEALS: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner']
export const PROTEIN_PER_MEAL_G_PER_KG = 0.4

// Un punto por comida que llega al umbral; sin peso no hay umbral y no se inventa (null).
export function proteinMealDots(
  proteinByMeal: Partial<Record<MealType, number | null>>,
  weightKg: number | null | undefined,
): boolean[] | null {
  if (!weightKg || !Number.isFinite(weightKg) || weightKg <= 0) return null
  const threshold = PROTEIN_PER_MEAL_G_PER_KG * weightKg
  return PROTEIN_MEALS.map((meal) => {
    const protein = proteinByMeal[meal]
    return protein !== null && protein !== undefined && protein >= threshold
  })
}

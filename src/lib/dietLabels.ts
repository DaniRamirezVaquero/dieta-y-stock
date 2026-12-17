import type { Database } from '@/types/database'

export type MealType = Database['public']['Enums']['meal_type']
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7
// Una dieta rota entre 1 y MAX_ROTATION_WEEKS semanas. El mismo límite está en los checks de la base de datos.
export const MAX_ROTATION_WEEKS = 4
export type RotationWeek = 1 | 2 | 3 | 4
export const ROTATION_WEEKS: readonly RotationWeek[] = Array.from(
  { length: MAX_ROTATION_WEEKS },
  (_, index) => (index + 1) as RotationWeek,
)
export const isRotationWeek = (value: number): value is RotationWeek =>
  Number.isInteger(value) && value >= 1 && value <= MAX_ROTATION_WEEKS

export const MEAL_ORDER: MealType[] = ['breakfast', 'mid_morning', 'lunch', 'snack', 'dinner']
export const MEAL_LABEL: Record<MealType, string> = {
  breakfast: 'Desayuno',
  mid_morning: 'Media mañana',
  lunch: 'Almuerzo',
  snack: 'Merienda',
  dinner: 'Cena',
}
const MEAL_FEMININE: MealType[] = ['mid_morning', 'snack', 'dinner']
// «el desayuno», «la merienda»: para frases como «en el desayuno».
export const mealWithArticle = (meal: MealType): string =>
  `${MEAL_FEMININE.includes(meal) ? 'la' : 'el'} ${MEAL_LABEL[meal].toLowerCase()}`
// «del desayuno», «de la merienda».
export const mealWithDe = (meal: MealType): string => mealWithArticle(meal).replace(/^el /, 'del ').replace(/^la /, 'de la ')

export const WEEKDAY_LABEL: Record<Weekday, string> = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
  7: 'Domingo',
}
export const WEEKDAY_SHORT: Record<Weekday, string> = {
  1: 'Lun',
  2: 'Mar',
  3: 'Mié',
  4: 'Jue',
  5: 'Vie',
  6: 'Sáb',
  7: 'Dom',
}

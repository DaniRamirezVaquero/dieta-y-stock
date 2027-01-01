import type { Catalog } from '@/lib/dayPortions'
import type { Food } from '@/lib/foods'
import type { MealExtra } from '@/lib/mealIntake'
import type { ConsumptionLine } from '@/lib/mealLogs'
import { equivalentGrams, swapMacro, type SwapMacro } from '@/lib/mealSwap'

// Lo añadido o puesto en lugar de otra cosa al confirmar, y la olla: lo comparten la pantalla de confirmar y el MCP.

// La categoría del alimento que se sustituye manda el macro que se iguala.
export const roleOfFood = (food: Food) =>
  food.category === 'protein' ? 'main_protein' : food.category === 'carb' ? 'main_carb' : 'line'

export const macroOfFood = (food: Food): SwapMacro => swapMacro(roleOfFood(food))

// Los gramos del alimento que entra en lugar de otro, igualando su macro; null si no se puede calcular.
export const replacementGrams = (from: Food, grams: number, to: Food): number | null =>
  equivalentGrams({ from, grams, to, macro: macroOfFood(from) })

// Un básico con calorías (el aceite) suma a los macros pero nunca sale del stock.
export const leavesStock = (line: ConsumptionLine, catalog: Catalog): boolean =>
  !('foodId' in line && catalog.foods.get(line.foodId)?.isStaple)

type Added = { userId: string; foodId: string; grams: number | null }

// Lo que sale del stock de lo añadido, a nombre de su persona.
export const addedStockLines = (added: Added[], catalog: Catalog): ConsumptionLine[] =>
  added.flatMap(({ userId, foodId, grams }): ConsumptionLine[] => {
    const line = { foodId, quantity: grams ?? 0, userId }
    return line.quantity > 0 && leavesStock(line, catalog) ? [line] : []
  })

// Lo añadido suma sus macros a la ración.
export const addedExtras = (added: Added[]): MealExtra[] =>
  added.map(({ foodId, grams }) => ({ foodId, planned: 0, eaten: grams ?? 0 }))

// Cambió algo de la olla compartida: quienes comen de ella quedan como «comido con cambios».
const POT_SAME = 0.05
export const potChanged = (entries: Array<{ owner: string | null; value: number | null; base: number }>): boolean =>
  entries.some(({ owner, value, base }) => owner === null && value !== null && Math.abs(value - base) > POT_SAME)

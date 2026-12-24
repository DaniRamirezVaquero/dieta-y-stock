import type { Catalog } from '@/lib/dayPortions'
import type { MealType } from '@/lib/dietLabels'
import { isEstimated, SIZE_TEXT } from '@/lib/mealConfirmationText'
import type { MealDetail } from '@/lib/mealDetail'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import { macrosOut, round, STATUS_TEXT } from '../shared'

const BY_EYE = 'byeye:'
// Un alimento suelto con papel: `loose:<alimento>[:n]` (dayPortions.ts).
const LOOSE = 'loose:'

// Lo que se apuntó distinto del plan, con nombres. `lines` no sale: son salidas de stock, y algunas son de la olla.
function changesOf(detail: MealDetail, catalog: Catalog, userId: string) {
  const food = (id: string) => catalog.foods.get(id)?.name ?? 'alimento borrado'
  const dish = (id: string) => catalog.dishes.get(id)?.name ?? 'plato borrado'
  const ingredients = new Map(
    [...catalog.dishes.values()].flatMap((item) => item.ingredients.map((line) => [line.id, line.foodName] as const)),
  )
  const mains = Object.entries(detail.mains).map(([key, grams]) => ({
    alimento: key.startsWith(BY_EYE)
      ? food(key.slice(BY_EYE.length))
      : key.startsWith(LOOSE)
        ? food(key.split(':')[1])
        : (ingredients.get(key) ?? 'alimento borrado'),
    gramos: round(grams),
  }))
  const mine = [...detail.added, ...detail.byEye]
    .filter((item) => item.userId === userId)
    .map((item) => ({ alimento: food(item.foodId), gramos: round(item.grams) }))
  const other = detail.other.map((item) => {
    if (item.kind === 'food') return { alimento: food(item.foodId), gramos: round(item.grams) }
    if (item.kind === 'leftover') return { plato: dish(item.dishId), raciones: item.servings }
    const ingredientes = item.lines.map((line) => ({ alimento: line.name, gramos: round(line.grams) }))
    return { plato: dish(item.dishId), ingredientes }
  })
  return [...mains, ...mine, ...other]
}

export function logOut(log: MealLog, catalog: Catalog) {
  const changes = log.detail ? changesOf(log.detail, catalog, log.userId) : []
  const estimated = isEstimated(log)
  return {
    estado: STATUS_TEXT[log.status],
    macros: macrosOut(log.macros),
    ...(log.auto ? { nota: 'Derivado del plan: estaba marcado como fuera' } : {}),
    ...(log.autoConfirmed ? { nota: 'Apuntada sola por la app' } : {}),
    ...(log.awaySize && !estimated ? { tamano: SIZE_TEXT[log.awaySize] } : {}),
    ...(estimated ? { macros_estimados: true } : {}),
    ...(log.estimate?.text ? { descripcion: log.estimate.text } : {}),
    ...(changes.length > 0 ? { apuntado: changes } : {}),
  }
}

export const logOf = (
  confirmations: MealConfirmation[],
  date: string,
  meal: MealType,
  userId: string,
): MealLog | null =>
  confirmations
    .find((item) => item.date === date && item.meal === meal)
    ?.logs.find((log) => log.userId === userId) ?? null

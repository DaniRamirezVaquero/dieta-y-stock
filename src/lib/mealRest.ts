// Issue 299: lo del plato que suma kcal y no tiene fila propia en la tarjeta (acompañamientos que se pesan y
// básicos como el aceite). Se enseña junto, como «Resto del plato», para que lo que se cuenta esté a la vista.
import type { MenuEntry } from '@/lib/dayMenu'
import { fixedLines, type Catalog } from '@/lib/dayPortions'

export type RestItem = { foodId: string; name: string; grams: number }

// Clave de «Resto del plato» entre las filas quitadas.
export const restKey = (userId: string) => `rest:${userId}`

export function restItems({
  entry,
  catalog,
  diners,
  shown,
}: {
  entry: MenuEntry
  catalog: Catalog
  // Entre cuántos se reparte lo «para varios días».
  diners: number
  // Alimentos que ya tienen fila en la tarjeta de esa persona.
  shown: ReadonlySet<string>
}): RestItem[] {
  const items = new Map<string, RestItem>()
  for (const line of fixedLines(entry, catalog)) {
    const food = catalog.foods.get(line.foodId)
    // Lo suelto de la opción ya tiene su fila.
    if (!food || line.dishId === null || !line.counts || line.grams === null || food.kcal <= 0 || shown.has(food.id)) continue
    const grams = line.grams / (line.basis === 'batch' ? Math.max(1, diners) : 1)
    const current = items.get(food.id)
    if (current) current.grams += grams
    else items.set(food.id, { foodId: food.id, name: food.name, grams })
  }
  return [...items.values()]
}

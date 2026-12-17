import type { ImportDraft, NewFood } from '@/lib/dietImport'
import { dataTargets } from '@/lib/dietFoodData'
import { isBlankMacros, type FoodData } from '@/lib/foodData'
import { foodKey } from '@/lib/foodNames'
import { isClearMatch, lookupFoodMacros } from '@/lib/foodSearch'

// Tope por importación: cada búsqueda llama a USDA y, si no hay nada, a Open Food Facts.
const MAX_SEARCHES = 12
const CONCURRENCY = 3

type Lookup = typeof lookupFoodMacros

// Alimentos nuevos de la revisión a los que se buscan macros por nombre: los que siguen sin ninguno.
// `skip`: los ya buscados, para no repetir una búsqueda al editar el borrador.
export function searchTargets(draft: ImportDraft, skip: ReadonlySet<string> = new Set()): NewFood[] {
  return dataTargets(draft)
    .filter((food) => isBlankMacros(food) && !skip.has(food.id))
    .slice(0, MAX_SEARCHES)
}

// Busca los macros de cada alimento y devuelve solo los resultados claros, con la misma forma que la respuesta de Gemini
// para volcarlos con `applyDraftData`. Un fallo de una búsqueda no afecta a las demás.
export async function searchDraftMacros(
  draft: ImportDraft,
  lookup: Lookup = lookupFoodMacros,
  skip: ReadonlySet<string> = new Set(),
): Promise<Map<string, FoodData>> {
  const targets = searchTargets(draft, skip)
  const found = new Map<string, FoodData>()
  for (let start = 0; start < targets.length; start += CONCURRENCY) {
    const batch = targets.slice(start, start + CONCURRENCY)
    const results = await Promise.all(batch.map((food) => lookup(food.name)))
    results.forEach(({ data }, index) => {
      const food = batch[index]
      const best = data?.find((candidate) => isClearMatch(food.name, candidate))
      if (best) found.set(foodKey(food.name), { macros: best.macros, unitGrams: new Map() })
    })
  }
  return found
}

import type { Catalog, ImportDraft, NewDish } from '@/lib/dietImport'
import { useOtherDish as switchToOtherDish } from '@/lib/dietMissingDishes'
import { usedNewDishes } from '@/lib/dietProblems'
import type { Dish } from '@/lib/dishes'
import { nameTokens } from '@/lib/foodNames'

// Palabras que no distinguen un plato de otro: Gemini las añade o quita al reescribir el nombre («Merluza a la
// plancha con…» / «Merluza con…», «Tostada integral con…» / «Tostada con…»).
const FILLER = new Set(['con', 'y', 'e', 'o', 'en', 'plancha', 'horno', 'integral', 'casero', 'casera', 'cocido', 'cocida'])

const significant = (name: string): string[] => nameTokens(name).filter((token) => !FILLER.has(token))

// Clave para comparar platos: sin relleno, sin orden y sin repetidos. Nunca se muestra.
const dishKey = (name: string): string => [...new Set(significant(name))].sort().join(' ')

const subset = (small: string[], big: string[]): boolean => small.every((token) => big.includes(token))

function sameFoods(a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(a)
  const right = new Set(b)
  return left.size === right.size && [...left].every((id) => right.has(id))
}

// El plato de la biblioteca que es el mismo que `dish` con otras palabras: mismo nombre salvo relleno y orden o, con
// los mismos alimentos, un nombre que contiene al otro. Contener el nombre no basta («… con atún» / «… con atún y
// burrata» son platos distintos), por eso se exigen los mismos ingredientes.
function lookalikeOf(dish: NewDish, catalog: Catalog): Dish | undefined {
  const key = dishKey(dish.draft.name)
  if (key === '') return undefined
  const byName = catalog.dishes.find((candidate) => dishKey(candidate.name) === key)
  if (byName) return byName
  const foodIds = dish.draft.ingredients.map((ingredient) => ingredient.foodId).filter(Boolean)
  if (foodIds.length === 0) return undefined
  const own = significant(dish.draft.name)
  return catalog.dishes.find((candidate) => {
    const theirs = significant(candidate.name)
    return sameFoods(foodIds, candidate.ingredients.map((ingredient) => ingredient.foodId)) && (subset(own, theirs) || subset(theirs, own))
  })
}

// Platos nuevos de la importación que ya existen en la biblioteca con otras palabras: se cambian por el de la
// biblioteca (queda en «Cambiados por otro», con «Deshacer»), en vez de duplicarlo.
export function reuseLookalikeDishes(draft: ImportDraft, catalog: Catalog): ImportDraft {
  let next = draft
  for (const dish of usedNewDishes(draft)) {
    if (dish.replacement !== null) continue
    const match = lookalikeOf(dish, catalog)
    if (match) next = switchToOtherDish(next, dish.draft.id, match.id, catalog)
  }
  return next
}

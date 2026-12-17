import { foodKey, nameTokens } from '@/lib/foodNames'

type NamedFood = { id: string; name: string }

export type LookalikeOptions = { excludeId?: string; limit?: number }
export type LookalikeResult<T extends NamedFood> = { exact: T | null; similar: T[] }

const MIN_KEY_LENGTH = 3
const DEFAULT_LIMIT = 3

type Closeness = { common: number; ratio: number }

// Cercanía entre dos nombres: null si ninguno contiene todas las palabras del otro; si no, palabras comunes y su proporción.
function closeness(wanted: string[], other: string[]): Closeness | null {
  if (wanted.length === 0 || other.length === 0) return null
  const common = wanted.filter((token) => other.includes(token)).length
  const contained = common === wanted.length || common === other.length
  return contained ? { common, ratio: common / Math.max(wanted.length, other.length) } : null
}

// Avisa de duplicados al escribir un alimento nuevo. `exact` usa la misma `foodKey` que la importación (más estricta
// que el índice único `lower(name)` de la base: aquí «Huevo» y «huevos» ya cuentan como el mismo).
export function lookalikeFoods<T extends NamedFood>(name: string, foods: readonly T[], options: LookalikeOptions = {}): LookalikeResult<T> {
  const { excludeId, limit = DEFAULT_LIMIT } = options
  const key = foodKey(name)
  if (key.length < MIN_KEY_LENGTH) return { exact: null, similar: [] }

  const wanted = nameTokens(name)
  let exact: T | null = null
  const scored: Array<{ food: T; near: Closeness }> = []
  for (const food of foods) {
    if (food.id === excludeId) continue
    if (foodKey(food.name) === key) {
      exact ??= food
      continue
    }
    const near = closeness(wanted, nameTokens(food.name))
    if (near) scored.push({ food, near })
  }
  scored.sort((a, b) => b.near.common - a.near.common || b.near.ratio - a.near.ratio || a.food.name.localeCompare(b.food.name, 'es'))
  return { exact, similar: scored.slice(0, limit).map((entry) => entry.food) }
}

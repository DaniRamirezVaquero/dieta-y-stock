import { normalizeSearch } from '@/lib/text'

const STOPWORDS = new Set(['de', 'del', 'el', 'la', 'los', 'las', 'al', 'a'])
const MIN_SINGULAR_LENGTH = 4
export const SIMILAR_MIN_SCORE = 0.5
const SIMILAR_LIMIT = 3

// Raíz de una palabra: quita el plural («huevos» → «huevo», «limones» → «limon»). La z y la c final comparten raíz
// para que singular y plural coincidan: «nueces»/«nuez» → «nuec», «dulces»/«dulce» → «dulc», «maíz» → «maic».
function singular(word: string): string {
  if (word.length < MIN_SINGULAR_LENGTH) return word
  if (word.endsWith('ces')) return word.slice(0, -2)
  const withoutS = word.endsWith('s') ? word.slice(0, -1) : word
  if (withoutS.endsWith('z')) return `${withoutS.slice(0, -1)}c`
  if (withoutS.endsWith('ce')) return withoutS.slice(0, -1)
  return /[nrldj]e$/.test(withoutS) ? withoutS.slice(0, -1) : withoutS
}

// Palabras significativas de un nombre de alimento, ya reducidas a su raíz.
export function nameTokens(name: string): string[] {
  return normalizeSearch(name)
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((word) => word !== '' && !STOPWORDS.has(word))
    .map(singular)
}

// Clave para comparar alimentos: ignora plurales, artículos, signos y espacios. Nunca se muestra.
export function foodKey(name: string): string {
  const key = nameTokens(name).join(' ')
  return key === '' ? normalizeSearch(name) : key
}

// Los candidatos que comparten palabras con el nombre (sin los de clave idéntica, que ya casan solos).
export function similarFoods<T extends { id: string; name: string }>(
  name: string,
  candidates: readonly T[],
  limit = SIMILAR_LIMIT,
): T[] {
  const wanted = nameTokens(name)
  const ownKey = foodKey(name)
  const scored: Array<{ food: T; score: number }> = []
  for (const food of candidates) {
    if (foodKey(food.name) === ownKey) continue
    const tokens = nameTokens(food.name)
    const common = wanted.filter((token) => tokens.includes(token)).length
    const score = common / Math.max(wanted.length, tokens.length, 1)
    if (score >= SIMILAR_MIN_SCORE) scored.push({ food, score })
  }
  return scored
    .sort((a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name, 'es'))
    .slice(0, limit)
    .map((entry) => entry.food)
}

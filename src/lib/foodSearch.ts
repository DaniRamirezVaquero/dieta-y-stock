import * as z from 'zod'
import { nameTokens } from '@/lib/foodNames'
import { kcalMismatch } from '@/lib/nutrition'
import { searchOffFoods, type OffMacros } from '@/lib/openFoodFacts'
import { failure, type Result } from '@/lib/result'
import { isAlcoholName } from '@/lib/stockDefaults'
import { supabase } from '@/lib/supabase'
import { normalizeSearch } from '@/lib/text'

const MIN_QUERY_LENGTH = 3
const MAX_EXTRA_WORDS = 1
const LOOKUP_FAILED = 'No hemos podido buscar los macros. Puedes escribirlos o pedirlos a Gemini.'

// Origen de la propuesta: usda = alimento genérico crudo (USDA FoodData Central), off = producto de Open Food Facts.
export type FoodCandidate = { source: 'usda' | 'off'; name: string; macros: OffMacros }

const usdaAnswer = z.object({
  candidates: z.array(
    z.object({
      macros: z.object({ kcal: z.number(), protein: z.number(), carbs: z.number(), fat: z.number() }),
    }),
  ),
})

// Palabras de la búsqueda que cubre el candidato y palabras que trae de más.
function overlap(query: string, name: string): { covered: number; extra: number; wanted: number } {
  const wanted = nameTokens(query)
  const tokens = nameTokens(name)
  const covered = wanted.filter((token) => tokens.includes(token)).length
  return { covered, extra: tokens.length - covered, wanted: wanted.length }
}

// Los candidatos que cubren todas las palabras buscadas: primero los de nombre más corto y, a igual, USDA (genérico).
export function rankCandidates(query: string, candidates: readonly FoodCandidate[]): FoodCandidate[] {
  return candidates
    .map((candidate) => ({ candidate, ...overlap(query, candidate.name) }))
    .filter((entry) => entry.wanted > 0 && entry.covered === entry.wanted)
    .sort((a, b) => a.extra - b.extra || (a.candidate.source === b.candidate.source ? 0 : a.candidate.source === 'usda' ? -1 : 1))
    .map((entry) => entry.candidate)
}

// Se rellena solo si es claramente ese alimento: cubre todas las palabras y trae como mucho una de más.
export function isClearMatch(query: string, candidate: FoodCandidate): boolean {
  const { covered, extra, wanted } = overlap(query, candidate.name)
  return wanted > 0 && covered === wanted && extra <= MAX_EXTRA_WORDS
}

async function usdaCandidates(name: string): Promise<FoodCandidate[]> {
  let data: unknown
  try {
    const answer = await supabase.functions.invoke<unknown>('food-search', { body: { name } })
    if (answer.error) return []
    data = answer.data
  } catch {
    return []
  }
  const parsed = usdaAnswer.safeParse(data)
  if (!parsed.success) return []
  // La coincidencia con el nombre ya la hizo el diccionario del servidor: el candidato lleva el nombre buscado.
  return parsed.data.candidates.map((candidate) => ({ source: 'usda' as const, name, macros: candidate.macros }))
}

// Open Food Facts lo rellenan voluntarios (a veces los kJ como kcal): sus calorías tienen que cuadrar con sus macros.
// USDA no se comprueba: son datos de laboratorio y la fibra de frutas y verduras descuadra la cuenta.
function isTrustworthy(query: string, { source, macros }: FoodCandidate): boolean {
  return source === 'usda' || !kcalMismatch(macros, isAlcoholName(query))
}

// Macros por 100 g de un alimento por su nombre: USDA primero (genéricos crudos) y, si no hay nada, Open Food Facts.
export async function lookupFoodMacros(name: string): Promise<Result<FoodCandidate[]>> {
  const query = name.trim()
  if (query.length < MIN_QUERY_LENGTH) return { data: [], error: null }
  const fromUsda = await usdaCandidates(query)
  if (fromUsda.length > 0) return { data: fromUsda, error: null }

  const off = await searchOffFoods(query)
  if (off.error) return failure(LOOKUP_FAILED)
  const candidates = off.data.map((food) => ({ source: 'off' as const, name: food.name, macros: food.macros }))
  return { data: rankCandidates(query, candidates.filter((candidate) => isTrustworthy(query, candidate))), error: null }
}

const MAX_PRODUCT_VARIANTS = 3
// Calificativos que cambian los macros: quitarlos daría los del alimento crudo (arroz cocido → arroz).
const PREPARED = new Set(['cocido', 'frito', 'hervido', 'asado', 'cocinado', 'precocinado', 'congelado', 'ahumado', 'tostado', 'seco', 'conserva', 'zumo', 'salsa', 'crema', 'batido'])

// Lo que sigue a estas palabras define el alimento («de pollo», «sin lactosa»): el recorte no lo puede quitar.
const CONNECTORS = new Set(['de', 'del', 'con', 'sin', 'al', 'en', 'y'])

// Cuántas palabras del nombre hay que conservar como mínimo: hasta la que sigue al último conector.
function minQueryWords(words: readonly string[]): number {
  const last = words.findLastIndex((word) => CONNECTORS.has(normalizeSearch(word)))
  return last < 0 ? 1 : Math.min(last + 2, words.length)
}

// Macros aproximados para un producto de tienda cuya ficha no los tiene: busca por su nombre y lo va acortando
// (quita la marca y lo que sobra del final) hasta dar con un alimento claro. Con el nombre acortado el candidato no
// puede traer palabras ajenas al producto («pavo» para un pollo). `query` dice con qué nombre se encontró.
export async function lookupByProductName(productName: string): Promise<{ candidate: FoodCandidate; query: string } | null> {
  const words = productName.trim().split(/\s+/).filter((word) => word !== '')
  const productTokens = nameTokens(productName)
  const minWords = minQueryWords(words)
  // Con un calificativo solo vale el nombre completo: acortarlo daría los macros del alimento sin preparar.
  const maxTries = productTokens.some((token) => PREPARED.has(token)) ? 1 : MAX_PRODUCT_VARIANTS
  for (let length = words.length, tries = 0; length >= minWords && tries < maxTries; length--, tries++) {
    const query = words.slice(0, length).join(' ')
    const { data } = await lookupFoodMacros(query)
    const belongs = (found: FoodCandidate) => length === words.length || nameTokens(found.name).every((token) => productTokens.includes(token))
    const candidate = data?.find((found) => isClearMatch(query, found) && belongs(found))
    if (candidate) return { candidate, query }
  }
  return null
}

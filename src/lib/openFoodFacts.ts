import * as z from 'zod'
import { failure, type Result } from '@/lib/result'

z.config(z.locales.es())

export type OffMacros = { kcal: number; protein: number; carbs: number; fat: number }

const EAN_PATTERN = /^\d{8,14}$/
const KCAL_MAX = 900
const MACRO_MAX = 100
const MACRO_TOTAL_MAX = 100
const TIMEOUT_MS = 10_000
const OFF_URL = 'https://world.openfoodfacts.org/api/v2/product/'

const NOT_IN_OFF = 'Este producto no está en Open Food Facts.'
const INCOMPLETE = 'Open Food Facts no tiene sus macros completos.'
// Los dos casos en que OFF no sirve para ese producto pero no está caído: se puede probar por nombre.
export const OFF_NO_MACROS_MESSAGES: readonly string[] = [NOT_IN_OFF, INCOMPLETE]
const OFF_DOWN = 'No hemos podido consultar Open Food Facts. Vuelve a intentarlo.'

// Los números pueden llegar como texto; «» o null no cuentan como 0 (z.coerce los convertiría).
const amount = (max: number) =>
  z.preprocess((value) => (typeof value === 'string' && value.trim() !== '' ? Number(value) : value), z.number().min(0).max(max))

const nutrimentsSchema = z.object({
  'energy-kcal_100g': amount(KCAL_MAX),
  proteins_100g: amount(MACRO_MAX),
  carbohydrates_100g: amount(MACRO_MAX),
  fat_100g: amount(MACRO_MAX),
})

// Macros por 100 g de la respuesta de OFF; null si falta alguno o no cuadran (los macros pesan como mucho 100 g).
export function parseOffMacros(json: unknown): OffMacros | null {
  const nutriments = (json as { product?: { nutriments?: unknown } } | null)?.product?.nutriments
  const parsed = nutrimentsSchema.safeParse(nutriments)
  if (!parsed.success) return null
  const n = parsed.data
  const total = n.proteins_100g + n.carbohydrates_100g + n.fat_100g
  if (total > MACRO_TOTAL_MAX) return null
  return { kcal: n['energy-kcal_100g'], protein: n.proteins_100g, carbs: n.carbohydrates_100g, fat: n.fat_100g }
}

// Se llama desde el navegador (OFF permite CORS) y solo se manda el EAN. Los macros se proponen: nunca se guardan solos.
export async function fetchOffMacros(ean: string): Promise<Result<OffMacros>> {
  if (!EAN_PATTERN.test(ean)) return failure(NOT_IN_OFF)
  let response: Response
  try {
    response = await fetch(`${OFF_URL}${ean}.json?fields=nutriments`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    return failure(OFF_DOWN)
  }
  if (response.status === 404) return failure(NOT_IN_OFF)
  if (!response.ok) return failure(OFF_DOWN)

  let json: unknown
  try {
    json = await response.json()
  } catch {
    return failure(OFF_DOWN)
  }
  if ((json as { status?: number } | null)?.status === 0) return failure(NOT_IN_OFF)
  const macros = parseOffMacros(json)
  return macros ? { data: macros, error: null } : failure(INCOMPLETE)
}

export type OffFood = { name: string; macros: OffMacros }

const SEARCH_URL = 'https://world.openfoodfacts.org/cgi/search.pl'
const SEARCH_MIN_LENGTH = 3
const SEARCH_PAGE_SIZE = 10
const SEARCH_MAX_RESULTS = 5

// Búsqueda por nombre (productos de marca con sus macros completos). Solo viaja el nombre; el servicio cae a ratos
// y entonces devuelve HTML, que se trata como «no disponible».
export async function searchOffFoods(name: string): Promise<Result<OffFood[]>> {
  const query = name.trim()
  if (query.length < SEARCH_MIN_LENGTH) return { data: [], error: null }
  const params = new URLSearchParams({
    search_terms: query,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: String(SEARCH_PAGE_SIZE),
    fields: 'product_name,nutriments',
    cc: 'es',
    lc: 'es',
  })
  let json: unknown
  try {
    const response = await fetch(`${SEARCH_URL}?${params.toString()}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!response.ok) return failure(OFF_DOWN)
    json = await response.json()
  } catch {
    return failure(OFF_DOWN)
  }
  const products = (json as { products?: unknown } | null)?.products
  if (!Array.isArray(products)) return failure(OFF_DOWN)
  const foods: OffFood[] = []
  for (const product of products as Array<{ product_name?: unknown; nutriments?: unknown } | null>) {
    const productName = typeof product?.product_name === 'string' ? product.product_name.trim() : ''
    const macros = parseOffMacros({ product: { nutriments: product?.nutriments } })
    if (productName !== '' && macros) foods.push({ name: productName, macros })
    if (foods.length === SEARCH_MAX_RESULTS) break
  }
  return { data: foods, error: null }
}

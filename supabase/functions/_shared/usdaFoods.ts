// Lógica pura de la búsqueda de macros en USDA FoodData Central (sin APIs de Deno: se testea con Vitest).
// La base es inglesa, así que un diccionario corto traduce los alimentos comunes; lo que no está se deja a OFF y Gemini.
export type Macros = { kcal: number; protein: number; carbs: number; fat: number }
export type UsdaCandidate = { description: string; macros: Macros }
export type FoodTerm = { query: string; head: string; raw: boolean }

const KCAL_MAX = 900
const MACRO_TOTAL_MAX = 100
const MAX_CANDIDATES = 3
const PAGE_SIZE = 25
const SEARCH_ENDPOINT = 'https://api.nal.usda.gov/fdc/v1/foods/search'
// 1008 = kcal (SR Legacy); en Foundation vienen como Atwater general (2047) o específico (2048).
const KCAL_IDS = [1008, 2047, 2048]
const PROTEIN_ID = 1003
const FAT_ID = 1004
const CARBS_ID = 1005

// es: nombre normalizado en singular · query: búsqueda en USDA · head: cómo empieza la descripción buscada.
const raw = (es: string, query: string, head: string): [string, FoodTerm] => [es, { query, head, raw: true }]
const cooked = (es: string, query: string, head: string): [string, FoodTerm] => [es, { query, head, raw: false }]

const DICTIONARY = new Map<string, FoodTerm>([
  raw('manzana', 'apples raw', 'apples'),
  raw('platano', 'bananas raw', 'bananas'),
  raw('naranja', 'oranges raw', 'oranges'),
  raw('pera', 'pears raw', 'pears'),
  raw('fresa', 'strawberries raw', 'strawberries'),
  raw('uva', 'grapes raw', 'grapes'),
  raw('melon', 'melons raw', 'melons'),
  raw('sandia', 'watermelon raw', 'watermelon'),
  raw('kiwi', 'kiwifruit raw', 'kiwifruit'),
  raw('limon', 'lemons raw', 'lemons'),
  raw('aguacate', 'avocados raw', 'avocados'),
  raw('tomate', 'tomatoes red ripe raw', 'tomatoes, red, ripe'),
  raw('cebolla', 'onions raw', 'onions'),
  raw('zanahoria', 'carrots raw', 'carrots'),
  raw('patata', 'potatoes raw', 'potatoes'),
  raw('lechuga', 'lettuce raw', 'lettuce'),
  raw('espinaca', 'spinach raw', 'spinach'),
  raw('brocoli', 'broccoli raw', 'broccoli'),
  raw('pimiento rojo', 'peppers sweet red raw', 'peppers, sweet, red'),
  raw('pimiento verde', 'peppers sweet green raw', 'peppers, sweet, green'),
  raw('pepino', 'cucumber raw', 'cucumber'),
  raw('calabacin', 'squash summer zucchini raw', 'squash, summer, zucchini'),
  raw('ajo', 'garlic raw', 'garlic'),
  raw('champinon', 'mushrooms white raw', 'mushrooms, white'),
  raw('pechuga de pollo', 'chicken broilers or fryers breast raw', 'chicken, broilers or fryers, breast'),
  raw('lomo de cerdo', 'pork fresh loin raw', 'pork, fresh, loin'),
  raw('salmon', 'fish salmon atlantic farmed raw', 'fish, salmon, atlantic, farmed'),
  raw('lenteja', 'lentils raw', 'lentils'),
  raw('garbanzo', 'chickpeas mature seeds raw', 'chickpeas (garbanzo beans, bengal gram), mature seeds'),
  raw('huevo', 'egg whole raw fresh', 'egg, whole'),
  raw('arroz', 'rice white long-grain regular raw', 'rice, white, long-grain, regular'),
  cooked('pasta', 'pasta dry enriched', 'pasta, dry'),
  cooked('avena', 'cereals oats regular and quick', 'cereals, oats'),
  cooked('pan blanco', 'bread white commercially prepared', 'bread, white'),
  cooked('almendra', 'nuts almonds', 'nuts, almonds'),
  cooked('nuez', 'nuts walnuts english', 'nuts, walnuts, english'),
  cooked('aceite de oliva', 'oil olive salad or cooking', 'oil, olive, salad or cooking'),
  cooked('leche entera', 'milk whole', 'milk, whole'),
  cooked('yogur natural', 'yogurt plain whole milk', 'yogurt, plain, whole milk'),
])

export function normalizeQuery(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

// Formas singulares posibles de un plural español: «tomates» → «tomate» (quita la s), «calabacines» → «calabacin»
// (quita es) y «nueces» → «nuez». Se prueban todas contra el diccionario.
function singularVariants(word: string): string[] {
  const out = [word]
  if (word.length > 3 && word.endsWith('s')) out.push(word.slice(0, -1))
  if (word.length > 4 && word.endsWith('es')) out.push(word.slice(0, -2))
  if (word.length > 4 && word.endsWith('ces')) out.push(`${word.slice(0, -3)}z`)
  return out
}

function keyVariants(key: string): string[] {
  return key.split(' ').reduce<string[]>((keys, word) => keys.flatMap((prefix) => singularVariants(word).map((variant) => `${prefix} ${variant}`.trim())), [''])
}

export function translateFood(name: string): FoodTerm | null {
  const key = normalizeQuery(name)
  if (key === '') return null
  for (const variant of keyVariants(key)) {
    const term = DICTIONARY.get(variant)
    if (term) return term
  }
  return null
}

export function searchUrl(query: string, apiKey: string): string {
  const params = new URLSearchParams({ query, dataType: 'Foundation,SR Legacy', pageSize: String(PAGE_SIZE), api_key: apiKey })
  return `${SEARCH_ENDPOINT}?${params.toString()}`
}

type RawNutrient = { nutrientId?: unknown; value?: unknown }
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

function nutrientValue(nutrients: readonly RawNutrient[], ids: readonly number[]): number | null {
  for (const id of ids) {
    const found = nutrients.find((n) => n.nutrientId === id)
    if (typeof found?.value === 'number' && Number.isFinite(found.value) && found.value >= 0) return found.value
  }
  return null
}

function startsAtBoundary(description: string, head: string): boolean {
  if (!description.startsWith(head)) return false
  const next = description[head.length]
  return next === undefined || next === ','
}

// Candidatos válidos de la respuesta de USDA: descripción que empieza por `head` (y cruda si se pide) con los cuatro macros.
export function parseUsdaSearch(json: unknown, head: string, requireRaw = true): UsdaCandidate[] {
  const foods = isRecord(json) ? json.foods : null
  if (!Array.isArray(foods)) return []
  const out: UsdaCandidate[] = []
  for (const item of foods) {
    if (!isRecord(item) || typeof item.description !== 'string' || !Array.isArray(item.foodNutrients)) continue
    const lower = item.description.toLowerCase()
    if (!startsAtBoundary(lower, head) || (requireRaw && !lower.includes('raw'))) continue
    const nutrients = item.foodNutrients as RawNutrient[]
    const kcal = nutrientValue(nutrients, KCAL_IDS)
    const protein = nutrientValue(nutrients, [PROTEIN_ID])
    const carbs = nutrientValue(nutrients, [CARBS_ID])
    const fat = nutrientValue(nutrients, [FAT_ID])
    if (kcal === null || protein === null || carbs === null || fat === null) continue
    if (kcal > KCAL_MAX || protein + carbs + fat > MACRO_TOTAL_MAX) continue
    out.push({ description: item.description, macros: { kcal, protein, carbs, fat } })
    if (out.length === MAX_CANDIDATES) break
  }
  return out
}

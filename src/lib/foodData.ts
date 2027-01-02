import * as z from 'zod'
import { FOODS_PER_CHUNK, promptFits, readJson, type ChunkSpec, type MissingFood } from '@/lib/dietChunks'
import { BROKEN_JSON_MESSAGE } from '@/lib/dietSchema'
import { foodKey } from '@/lib/foodNames'
import { UNIT_GRAMS_MAX, type FoodDraft } from '@/lib/foods'
import { formatNumber, kcalMismatch } from '@/lib/nutrition'
import { failure, type Result } from '@/lib/result'
import { isAlcoholName } from '@/lib/stockDefaults'
import { normalizeSearch } from '@/lib/text'

// Datos que una IA propone de un alimento: solo macros por 100 g y gramos de unidades. Nada más del alimento cambia.
export type FoodMacros = { kcal: number; protein: number; carbs: number; fat: number }
export type FoodData = { macros: FoodMacros | null; unitGrams: Map<string, number> }

const KCAL_MAX = 900
const MACRO_MAX = 100
const MACRO_TOTAL_MAX = 100
const NO_DATA_MESSAGE = 'La respuesta no trae los datos de ninguno de los alimentos pedidos.'

export const isBlankMacros = (food: Pick<FoodDraft, 'kcal' | 'protein' | 'carbs' | 'fat'>): boolean =>
  [food.kcal, food.protein, food.carbs, food.fat].every((value) => value.trim() === '')

// Unidades con nombre y sin gramos escritos.
export const unitsWithoutGrams = (draft: Pick<FoodDraft, 'units'>) =>
  draft.units.filter((unit) => unit.name.trim() !== '' && unit.grams.trim() === '')

// Qué falta de un alimento (sus unidades sin gramos); null si tiene macros (aunque sea alguno) y todas sus unidades pesan.
export function missingData(draft: FoodDraft): MissingFood | null {
  const name = draft.name.trim()
  if (name === '') return null
  const units = unitsWithoutGrams(draft).map((unit) => unit.name.trim())
  return isBlankMacros(draft) || units.length > 0 ? { name, units } : null
}

const MACROS_FORMAT = '`kcal`, `proteina`, `hidratos`, `grasa` (por 100 g en crudo) y `unidades`: [{ "nombre": …, "gramos": … }]'

// Prompt de solo datos: lleva nombres y unidades, nunca el catálogo ni el documento. Para Gemini añade lo que exige el
// esquema del trozo `foods` (tipo, tienda, ubicación), que luego no se usa.
export function foodDataPrompt(foods: MissingFood[], forGemini: boolean): string {
  const lines = foods.map((food) => (food.units.length > 0 ? `- ${food.name} (unidades: ${food.units.join(', ')})` : `- ${food.name}`))
  const parts = [
    `Devuelve un JSON { "alimentos_nuevos": [ … ] } con EXACTAMENTE estos alimentos, uno por nombre y con ese nombre exacto (\`nombre\`). De cada uno: ${MACROS_FORMAT}. Macros en crudo según las tablas BEDCA (si el nombre dice «cocido», tal cual). En \`unidades\`, los gramos de cada unidad casera indicada; si no hay unidades, una lista vacía.`,
  ]
  if (forGemini) {
    parts.push('Rellena también `tipo` (proteina, hidrato u otro), `tienda` y `ubicacion` con lo más probable: solo se usarán los macros y los gramos.')
  }
  parts.push(lines.join('\n'))
  return parts.join('\n\n')
}

// Lotes de la petición a Gemini: tipo `foods` (el de la importación) y solo nombres.
export function foodDataSpecs(foods: MissingFood[]): ChunkSpec[] {
  const specs: ChunkSpec[] = []
  for (let start = 0; start < foods.length; start += FOODS_PER_CHUNK) {
    specs.push({
      kind: 'foods',
      week: null,
      position: specs.length,
      dishes: [],
      foods: foods.slice(start, start + FOODS_PER_CHUNK).map((food) => food.name),
    })
  }
  return specs
}

export const foodDataPromptFor = (spec: ChunkSpec, foods: MissingFood[]): string => {
  const wanted = new Set(spec.foods.map(foodKey))
  return foodDataPrompt(
    foods.filter((food) => wanted.has(foodKey(food.name))),
    true,
  )
}

export const foodDataFits = (prompts: string[]) => prompts.every(promptFits)

// Números que pueden llegar con coma decimal o como texto; «» y null no cuentan como 0.
const amount = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() !== '' ? Number(value.trim().replace(',', '.')) : value),
    z.number().min(0).max(max),
  )
const gramsSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() !== '' ? Number(value.trim().replace(',', '.')) : value),
  z.number().gt(0).max(UNIT_GRAMS_MAX),
)

const pick = (item: Record<string, unknown>, keys: string[]): unknown => keys.map((key) => item[key]).find((value) => value !== undefined)

function macrosOf(item: Record<string, unknown>, hasAlcohol: boolean): FoodMacros | null {
  const kcal = amount(KCAL_MAX).safeParse(pick(item, ['kcal']))
  const protein = amount(MACRO_MAX).safeParse(pick(item, ['proteina', 'proteinas']))
  const carbs = amount(MACRO_MAX).safeParse(pick(item, ['hidratos', 'carbohidratos']))
  const fat = amount(MACRO_MAX).safeParse(pick(item, ['grasa', 'grasas']))
  if (!kcal.success || !protein.success || !carbs.success || !fat.success) return null
  if (protein.data + carbs.data + fat.data > MACRO_TOTAL_MAX) return null
  const macros = { kcal: kcal.data, protein: protein.data, carbs: carbs.data, fat: fat.data }
  return kcalMismatch(macros, hasAlcohol) ? null : macros
}

function unitGramsOf(item: Record<string, unknown>): Map<string, number> {
  const grams = new Map<string, number>()
  const units = Array.isArray(item.unidades) ? item.unidades : []
  for (const unit of units) {
    if (unit === null || typeof unit !== 'object') continue
    const { nombre, gramos } = unit as { nombre?: unknown; gramos?: unknown }
    const parsed = gramsSchema.safeParse(gramos)
    if (typeof nombre === 'string' && nombre.trim() !== '' && parsed.success) grams.set(normalizeSearch(nombre), parsed.data)
  }
  return grams
}

// Quita las vallas de código y el texto de alrededor: de la primera `{` o `[` a su cierre. Una lista sin envolver se envuelve.
function normalizeAnswer(answer: string): string {
  const text = answer.replace(/```[a-zA-Z]*/g, '').trim()
  const first = text.search(/[[{]/)
  if (first < 0 || text[first] === '{') return text
  const last = text.lastIndexOf(']')
  return `{"alimentos_nuevos": ${text.slice(first, last >= first ? last + 1 : undefined)}}`
}

function rawItems(json: Record<string, unknown>): unknown[] {
  for (const key of ['alimentos_nuevos', 'alimentos']) if (Array.isArray(json[key])) return json[key] as unknown[]
  return []
}

// Lee la respuesta de la IA: datos por clave de alimento (`foodKey`), solo de los nombres pedidos. Lo que no cuadra
// (macros imposibles, gramos fuera de rango) se descarta pieza a pieza; si no queda nada de lo pedido, es un error.
export function parseFoodDataAnswer(answer: string, names: string[]): Result<Map<string, FoodData>> {
  const read = readJson(normalizeAnswer(answer))
  if (!read.ok) return failure(read.errors[0] ?? BROKEN_JSON_MESSAGE)
  const wanted = new Set(names.map(foodKey))
  const found = new Map<string, FoodData>()
  for (const raw of rawItems(read.json)) {
    if (raw === null || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const key = typeof item.nombre === 'string' ? foodKey(item.nombre) : ''
    if (!wanted.has(key) || found.has(key)) continue
    found.set(key, { macros: macrosOf(item, isAlcoholName(key)), unitGrams: unitGramsOf(item) })
  }
  return found.size > 0 ? { data: found, error: null } : failure(NO_DATA_MESSAGE)
}

export type AppliedData = { draft: FoodDraft; macros: boolean; units: number }

// Vuelca los datos en el borrador: macros solo si los cuatro están vacíos y gramos solo en unidades vacías. Nunca pisa lo escrito.
export function applyFoodData(draft: FoodDraft, data: FoodData): AppliedData {
  const macros = data.macros !== null && isBlankMacros(draft)
  let units = 0
  const nextUnits = draft.units.map((unit) => {
    const grams = data.unitGrams.get(normalizeSearch(unit.name))
    if (grams === undefined || unit.name.trim() === '' || unit.grams.trim() !== '') return unit
    units += 1
    return { ...unit, grams: formatNumber(grams, 2) }
  })
  if (!macros && units === 0) return { draft, macros: false, units: 0 }
  const filled = macros && data.macros
    ? {
        kcal: formatNumber(data.macros.kcal),
        protein: formatNumber(data.macros.protein),
        carbs: formatNumber(data.macros.carbs),
        fat: formatNumber(data.macros.fat),
      }
    : {}
  return { draft: { ...draft, ...filled, units: nextUnits }, macros, units }
}

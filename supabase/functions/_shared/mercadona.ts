// Lógica pura del sync de Mercadona (sin APIs de Deno: se testea con Vitest). La API es no oficial y puede
// cambiar: todo lo malformado se descarta sin lanzar. NO se copia ningún campo de precio.

// Raíces que no son comida ni bebida (cuidado del hogar, limpieza, bebé…): se copian igual que el resto y esta
// lista solo clasifica — la búsqueda de alimentos las excluye y la de la lista de la compra las incluye.
export const NON_FOOD_ROOT_IDS: ReadonlySet<number> = new Set([20, 21, 22, 23, 24, 25, 26])
export const SYNC_BATCH = 25
export const STALE_DAYS = 7
export const TIME_BUDGET_MS = 100_000
export const FETCH_TIMEOUT_MS = 15_000
export const UNPUBLISH_AFTER_DAYS = 30

const MS_PER_DAY = 86_400_000
const NAME_MAX = 200
const CATEGORY_NAME_MAX = 120
const PACKAGING_MAX = 60
const UNIT_NAME_MAX = 30
const THUMBNAIL_PREFIX = 'https://prod-mercadona.imgix.net/'
const WAREHOUSE_PATTERN = /^[a-z]{3}\d{1,2}$/
const PRODUCT_ID_PATTERN = /^\d{1,10}$/
const SIZE_FORMATS = ['kg', 'l', 'ud'] as const

export type SizeFormat = (typeof SIZE_FORMATS)[number]

// `position`: orden de aparición en el árbol de la API (raíz y luego subcategoría), el de los pasillos de la tienda.
export type Subcategory = { id: number; name: string; rootId: number; rootName: string | null; position: number }

export type ProductRow = {
  id: string
  display_name: string
  packaging: string | null
  thumbnail_url: string | null
  category_id: number
  size_format: SizeFormat | null
  unit_size: number | null
  total_units: number | null
  unit_name: string | null
  pack_size: number | null
  drained_weight: number | null
  approx_size: boolean
  is_pack: boolean
  search_name: string
  published: boolean
  seen_at: string
}

export type CategoryRow = { id: number; synced_at: string | null; root_id?: number | null }

type Rec = Record<string, unknown>

const isRecord = (value: unknown): value is Rec => typeof value === 'object' && value !== null && !Array.isArray(value)

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const positiveOrNull = (value: unknown): number | null => {
  const n = asNumber(value)
  return n !== null && n > 0 ? n : null
}

// Las columnas son numeric(9,3): se redondea aquí para que un 0,0004 kg (azafrán) no acabe en 0 y rompa el CHECK.
// Un valor fuera de rango (numeric(9,3) llega a 999999,999; integer a ~2e9) haría fallar el upsert de la categoría entera,
// que se reintentaría cada hora hasta despublicarla: se descarta a null.
const DECIMALS_FACTOR = 1000
export const MAX_SIZE = 1_000_000
export const MAX_TOTAL_UNITS = 100_000
const sizeOrNull = (value: unknown): number | null => {
  const n = positiveOrNull(value)
  if (n === null || n >= MAX_SIZE) return null
  const rounded = Math.round(n * DECIMALS_FACTOR) / DECIMALS_FACTOR
  return rounded > 0 && rounded < MAX_SIZE ? rounded : null
}

const textOrNull = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().slice(0, max)
  return trimmed === '' ? null : trimmed
}

// Misma normalización que src/lib/text.ts#normalizeSearch, más espacios colapsados.
export function normalizeName(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function isValidProductId(id: unknown): id is string {
  return typeof id === 'string' && PRODUCT_ID_PATTERN.test(id)
}

// Sin almacén válido se pide el surtido por defecto (la API ignora un wh desconocido).
export function apiUrl(path: string, warehouse: string | null | undefined): string {
  const base = `https://tienda.mercadona.es/api/${path}?lang=es`
  return warehouse && WAREHOUSE_PATTERN.test(warehouse) ? `${base}&wh=${warehouse}` : base
}

// Todas las subcategorías del árbol de categorías (comida y casa), con su sección (raíz) y su posición en la tienda.
export function mercadonaSubcategories(tree: unknown): Subcategory[] {
  if (!isRecord(tree) || !Array.isArray(tree.results)) return []
  const out: Subcategory[] = []
  for (const root of tree.results) {
    if (!isRecord(root)) continue
    const rootId = asNumber(root.id)
    if (rootId === null || !Array.isArray(root.categories)) continue
    const rootName = textOrNull(root.name, CATEGORY_NAME_MAX)
    for (const sub of root.categories) {
      if (!isRecord(sub)) continue
      const id = asNumber(sub.id)
      const name = textOrNull(sub.name, CATEGORY_NAME_MAX)
      if (id !== null && name !== null) out.push({ id, name, rootId, rootName, position: out.length })
    }
  }
  return out
}

// Aplana categories[].products[] de la respuesta de una subcategoría.
export function productsOfCategory(json: unknown): Rec[] {
  if (!isRecord(json) || !Array.isArray(json.categories)) return []
  const out: Rec[] = []
  for (const category of json.categories) {
    if (!isRecord(category) || !Array.isArray(category.products)) continue
    for (const product of category.products) if (isRecord(product)) out.push(product)
  }
  return out
}

// Fila de la copia. De price_instructions solo se leen los campos de formato: nunca los de precio.
export function toProductRow(apiProduct: unknown, categoryId: number, nowIso: string): ProductRow | null {
  if (!isRecord(apiProduct)) return null
  const id = typeof apiProduct.id === 'number' ? String(apiProduct.id) : apiProduct.id
  const displayName = textOrNull(apiProduct.display_name, NAME_MAX)
  if (!isValidProductId(id) || displayName === null) return null

  const packaging = textOrNull(apiProduct.packaging, PACKAGING_MAX)
  const instructions = isRecord(apiProduct.price_instructions) ? apiProduct.price_instructions : {}
  const format = typeof instructions.size_format === 'string' ? instructions.size_format.toLowerCase() : ''
  const thumbnail = typeof apiProduct.thumbnail === 'string' ? apiProduct.thumbnail : ''
  const rawUnits = positiveOrNull(instructions.total_units)
  const totalUnits = rawUnits !== null && Math.round(rawUnits) >= 1 && Math.round(rawUnits) <= MAX_TOTAL_UNITS ? Math.round(rawUnits) : null

  return {
    id,
    display_name: displayName,
    packaging,
    thumbnail_url: thumbnail.startsWith(THUMBNAIL_PREFIX) ? thumbnail : null,
    category_id: categoryId,
    size_format: (SIZE_FORMATS as readonly string[]).includes(format) ? (format as SizeFormat) : null,
    unit_size: sizeOrNull(instructions.unit_size),
    total_units: totalUnits,
    unit_name: textOrNull(instructions.unit_name, UNIT_NAME_MAX),
    pack_size: sizeOrNull(instructions.pack_size),
    drained_weight: sizeOrNull(instructions.drained_weight),
    approx_size: instructions.approx_size === true,
    is_pack: instructions.is_pack === true,
    search_name: normalizeName(`${displayName} ${packaging ?? ''}`),
    published: apiProduct.published !== false,
    seen_at: nowIso,
  }
}

// Primero las nunca copiadas (las de casa antes que las de comida: al repoblar la copia con las raíces de casa,
// papel higiénico y compañía no esperan detrás de subcategorías nuevas de comida) y luego las más antiguas con
// más de STALE_DAYS, hasta `limit`.
export function pickStaleCategories(rows: readonly CategoryRow[], now: Date, limit: number): number[] {
  const cutoff = now.getTime() - STALE_DAYS * MS_PER_DAY
  const never = rows
    .filter((row) => row.synced_at === null)
    .sort((a, b) => Number(isHouseholdRoot(b.root_id)) - Number(isHouseholdRoot(a.root_id)))
  const old = rows
    .filter((row) => row.synced_at !== null && new Date(row.synced_at).getTime() < cutoff)
    .sort((a, b) => new Date(a.synced_at as string).getTime() - new Date(b.synced_at as string).getTime())
  return [...never, ...old].slice(0, limit).map((row) => row.id)
}

export function isHouseholdRoot(rootId: number | null | undefined): boolean {
  return rootId !== null && rootId !== undefined && NON_FOOD_ROOT_IDS.has(rootId)
}

// ¿Hay que volver a pedir el árbol? Sin categorías, con el árbol visto hace más de STALE_DAYS o sin ninguna raíz
// de casa todavía (la copia anterior solo guardaba comida: sin esto, las de casa esperarían al ciclo de 7 días).
export function treeIsStale(latestSeenAt: string | null, now: Date, hasHouseholdRoots = true): boolean {
  return !hasHouseholdRoots || latestSeenAt === null || new Date(latestSeenAt).getTime() < now.getTime() - STALE_DAYS * MS_PER_DAY
}

import { nameTokens } from '@/lib/foodNames'
import { formatNumber } from '@/lib/nutrition'
import { capitalizeFirst } from '@/lib/text'

// Producto de la copia de Mercadona. Sin precios: no se guardan ni se muestran.
export type MercadonaProduct = {
  id: string
  name: string
  packaging: string | null
  thumbnailUrl: string | null
  sizeFormat: 'kg' | 'l' | 'ud' | null
  unitSize: number | null
  totalUnits: number | null
  unitName: string | null
  packSize: number | null
  drainedWeight: number | null
  approx: boolean
  isPack: boolean
  ean: string | null
  // Subcategoría (pasillo) de la tienda; null si no se conoce.
  categoryId: number | null
}

export const PRODUCT_COLUMNS =
  'id, display_name, packaging, thumbnail_url, size_format, unit_size, total_units, unit_name, pack_size, drained_weight, approx_size, is_pack, ean, category_id'

export type ProductRowInput = {
  id: string
  display_name: string
  packaging: string | null
  thumbnail_url: string | null
  size_format: string | null
  unit_size: number | string | null
  total_units: number | null
  unit_name: string | null
  pack_size: number | string | null
  drained_weight: number | string | null
  approx_size: boolean
  is_pack: boolean
  ean: string | null
  // Opcional: los datos de prueba anteriores a la fase 31 no la traen.
  category_id?: number | null
}

// Productos que se ven de una búsqueda antes de «Ver más».
export const VISIBLE_PRODUCTS = 5

const GRAMS_PER_KG = 1000
const ML_PER_L = 1000
const THUMBNAIL_HOST = 'https://prod-mercadona.imgix.net/'
const THUMBNAIL_PX = 96
const PURCHASE_UNIT_MAX_LENGTH = 30
const FALLBACK_UNIT_NAME = 'envase'
const FALLBACK_PACK_NAME = 'pack'

// numeric de Postgres puede llegar como texto.
const toNumberOrNull = (value: number | string | null): number | null => {
  if (value === null) return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

export function toMercadonaProduct(row: ProductRowInput): MercadonaProduct {
  const format = row.size_format
  return {
    id: row.id,
    name: row.display_name,
    packaging: row.packaging,
    thumbnailUrl: row.thumbnail_url,
    sizeFormat: format === 'kg' || format === 'l' || format === 'ud' ? format : null,
    unitSize: toNumberOrNull(row.unit_size),
    totalUnits: row.total_units,
    unitName: row.unit_name,
    packSize: toNumberOrNull(row.pack_size),
    drainedWeight: toNumberOrNull(row.drained_weight),
    approx: row.approx_size,
    isPack: row.is_pack,
    ean: row.ean,
    categoryId: row.category_id ?? null,
  }
}

const roundToTenth = (value: number) => Math.round(value * 10) / 10

// Gramos de UNA unidad de compra (lo que el ticket cuenta como ×1): el escurrido si lo hay; si no, el total en
// kg o L × 1000 (se asume 1 g/ml). 'ud' o sin tamaño → null: los huevos no tienen gramos en la API.
export function productGrams(p: MercadonaProduct): number | null {
  if (p.sizeFormat === null || p.sizeFormat === 'ud') return null
  if (p.drainedWeight !== null) return roundToTenth(p.drainedWeight * GRAMS_PER_KG)
  if (p.unitSize === null) return null
  return roundToTenth(p.unitSize * GRAMS_PER_KG)
}

function weightText(kg: number): string {
  return `${formatNumber(roundToTenth(kg * GRAMS_PER_KG))} g`
}

function totalSizeText(p: MercadonaProduct): string | null {
  if (p.unitSize === null || p.sizeFormat === null) return null
  const approx = p.approx ? '≈' : ''
  if (p.sizeFormat === 'ud') return `${formatNumber(p.unitSize)} ud`
  if (p.sizeFormat === 'l') {
    return p.unitSize < 1 ? `${approx}${formatNumber(p.unitSize * ML_PER_L)} ml` : `${approx}${formatNumber(p.unitSize)} L`
  }
  return `${approx}${weightText(p.unitSize)}`
}

// «Bandeja · ≈520 g», «Pack 3 × 60 g · 180 g escurrido», «Brik · 1 L», «Paquete · 24 ud»
export function productFormatText(p: MercadonaProduct): string {
  const parts: string[] = []
  const isCountedPack = p.isPack && p.totalUnits !== null && p.packSize !== null && p.sizeFormat === 'kg'
  if (isCountedPack) {
    parts.push(`Pack ${p.totalUnits} × ${weightText(p.packSize as number)}`)
    if (p.drainedWeight !== null) parts.push(`${weightText(p.drainedWeight)} escurrido`)
    else if (p.unitSize !== null) parts.push(weightText(p.unitSize))
    return parts.join(' · ')
  }
  if (p.packaging) parts.push(p.packaging)
  const size = totalSizeText(p)
  if (size) parts.push(size)
  return parts.join(' · ')
}

// Nombre de la unidad casera al usar el producto como formato de compra: el envase con la primera en mayúscula (como
// el resto de unidades de casa), «Pack» si es un pack sin envase, o «Envase».
export function purchaseUnitName(p: MercadonaProduct): string {
  const base = p.packaging?.trim().toLowerCase() || (p.isPack ? FALLBACK_PACK_NAME : FALLBACK_UNIT_NAME)
  return capitalizeFirst(base).slice(0, PURCHASE_UNIT_MAX_LENGTH)
}

// Miniatura más ligera: w/h de imgix a `size` (DPR 2 de 48 px). Solo URLs del CDN de Mercadona; si no, null.
export function thumbnailUrl(url: string | null, size = THUMBNAIL_PX): string | null {
  if (!url || !url.startsWith(THUMBNAIL_HOST)) return null
  try {
    const parsed = new URL(url)
    if (parsed.hostname !== 'prod-mercadona.imgix.net') return null
    parsed.searchParams.set('w', String(size))
    parsed.searchParams.set('h', String(size))
    return parsed.toString()
  } catch {
    return null
  }
}

// true si el producto no comparte ninguna palabra con el alimento: se avisa con suavidad, no se impide.
export function productSeemsUnrelated(foodName: string, product: MercadonaProduct): boolean {
  const wanted = new Set(nameTokens(foodName))
  if (wanted.size === 0) return false
  return !nameTokens(product.name).some((token) => wanted.has(token))
}

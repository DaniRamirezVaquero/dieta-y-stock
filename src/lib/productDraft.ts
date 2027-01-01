import { UNIT_GRAMS_MAX } from '@/lib/amountLimits'
import type { FoodDraft } from '@/lib/foods'
import { productGrams, purchaseUnitName, type MercadonaProduct } from '@/lib/mercadonaFormat'
import { formatNumber } from '@/lib/nutrition'
import { DEFAULT_PURCHASE_STEP_G } from '@/lib/purchaseRounding'

// Con qué arranca la ficha de un alimento nuevo pedido desde un desplegable.
// manual: se pidió «Crear a mano» tras buscar, así que la ficha no vuelve a buscar.
export type FoodPrefill = { name: string; product?: MercadonaProduct; manual?: boolean }

const NO_WEIGHT_HINT = 'Este producto no indica su peso.'
const TOO_HEAVY_HINT = `El envase pesa más de ${formatNumber(UNIT_GRAMS_MAX / 1000)} kg.`

// Por qué no se puede usar el producto como formato de compra (null = se puede).
export function formatBlocker(grams: number | null): string | null {
  if (grams === null) return NO_WEIGHT_HINT
  return grams > UNIT_GRAMS_MAX ? TOO_HEAVY_HINT : null
}

// Lo que Mercadona llama a las piezas de un pack, cuando cada una va cerrada por su cuenta (se abren de una en una).
// Lonchas, rebanadas o cápsulas van dentro de un mismo envase: no cuentan.
const SEALED_UNIT_NAMES: Record<string, string> = {
  'ud.': 'Ud', latas: 'Lata', paquetes: 'Paquete', briks: 'Brik', 'mini briks': 'Brik', botellas: 'Botella',
  'mini botellas': 'Botella', botellines: 'Botellín', botes: 'Bote', bandejas: 'Bandeja', tarrinas: 'Tarrina',
  tarritos: 'Tarrito', vasitos: 'Vasito', bolsas: 'Bolsa', sobres: 'Sobre',
}
const MAX_SEALED_UNITS = 24

// La pieza suelta de un multipack («Paquete» de 150 g en un Pack-2 de 300 g); null si el producto no es uno.
function innerUnit(product: MercadonaProduct, grams: number): { name: string; grams: number } | null {
  const count = product.totalUnits
  const name = SEALED_UNIT_NAMES[product.unitName?.trim().toLowerCase() ?? '']
  if (!product.isPack || count === null || count < 2 || count > MAX_SEALED_UNITS || !name) return null
  if (name === purchaseUnitName(product)) return null
  return { name, grams: Math.round((grams / count) * 10) / 10 }
}

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

// Propone la unidad suelta sin pisar la elegida. Una unidad que ya se llame así se usa con sus gramos.
function openUnitChange(draft: FoodDraft, units: FoodDraft['units'], product: MercadonaProduct, grams: number): Partial<FoodDraft> {
  const inner = innerUnit(product, grams)
  if (!inner || (draft.openUnit ?? '') !== '') return {}
  const existing = units.find((unit) => sameText(unit.name, inner.name))
  if (existing) return { units, openUnit: existing.name }
  return {
    units: [...units, { key: crypto.randomUUID(), name: inner.name, grams: formatNumber(inner.grams) }],
    openUnit: inner.name,
  }
}

// Añade la unidad del producto (o actualiza la que ya tenga ese nombre) y la deja como unidad de compra.
export function purchaseFormatChange(draft: FoodDraft, product: MercadonaProduct, grams: number): Partial<FoodDraft> {
  const name = purchaseUnitName(product)
  const gramsText = formatNumber(grams)
  const sameName = (unit: FoodDraft['units'][number]) => unit.name.trim().toLowerCase() === name.toLowerCase()
  const units = draft.units.some(sameName)
    ? draft.units.map((unit) => (sameName(unit) ? { ...unit, name, grams: gramsText } : unit))
    : [...draft.units, { key: crypto.randomUUID(), name, grams: gramsText }]
  return { units, purchaseUnit: name, purchaseStepG: '', ...openUnitChange(draft, units, product, grams) }
}

// «¿Cuánto trae el paquete?» (#309): la unidad «paquete» (la que hubiera con ese nombre toma esos gramos) pasa a ser la
// de compra.
export function packChange(draft: FoodDraft, grams: number): Partial<FoodDraft> {
  const name = 'paquete'
  const gramsText = formatNumber(grams)
  const existing = draft.units.find((unit) => sameText(unit.name, name))
  const units = existing
    ? draft.units.map((unit) => (unit === existing ? { ...unit, grams: gramsText } : unit))
    : [...draft.units, { key: crypto.randomUUID(), name, grams: gramsText }]
  return { units, purchaseUnit: existing?.name ?? name, purchaseStepG: '' }
}

// Fase 34 B. «Al peso»: se pide en gramos y el producto vinculado queda como referencia, no como envase que fuerza la
// cantidad. Es lo mismo que tener un múltiplo de compra y ninguna unidad de compra (`purchaseFormat` lo respeta antes
// que el envase del producto), así que no hay campo nuevo ni migración.
export const isByWeight = (draft: Pick<FoodDraft, 'purchaseUnit' | 'purchaseStepG'>): boolean =>
  draft.purchaseUnit === '' && draft.purchaseStepG.trim() !== ''

// Pasa a «al peso» con el paso por defecto si no tenía uno.
export function byWeightChange(draft: Pick<FoodDraft, 'purchaseStepG'>): Partial<FoodDraft> {
  const step = draft.purchaseStepG.trim() !== '' ? draft.purchaseStepG : String(DEFAULT_PURCHASE_STEP_G)
  return { purchaseUnit: '', purchaseStepG: step }
}

export function formatNoticeText(product: MercadonaProduct, grams: number): string {
  const format = `Se compra por: ${purchaseUnitName(product)} (${formatNumber(grams)} g)`
  const inner = innerUnit(product, grams)
  return inner ? `${format}, con ${product.totalUnits} sueltas dentro: ${inner.name} (${formatNumber(inner.grams)} g)` : format
}

export type ProductChangeOptions = {
  // El nombre del borrador pasa a ser el del producto aunque ya hubiera texto (lo escrito era solo la búsqueda).
  useProductName?: boolean
}

// Lo que rellena elegir un producto, sin pisar lo escrito: el vínculo, la tienda, el nombre y el formato de compra.
// `notice` cuenta el formato puesto, si se ha puesto alguno.
export function productChange(
  draft: FoodDraft,
  product: MercadonaProduct,
  { useProductName = false }: ProductChangeOptions = {},
): { change: Partial<FoodDraft>; notice: string | null } {
  const grams = productGrams(product)
  // Un alimento ya «al peso» conserva su elección: el envase del producto nuevo no la pisa.
  const withFormat = draft.purchaseUnit === '' && draft.purchaseStepG.trim() === '' && grams !== null && formatBlocker(grams) === null
  // El pack ya era su unidad de compra y solo le faltaba decir qué trae dentro.
  const samePack =
    !withFormat &&
    grams !== null &&
    draft.units.some(
      (unit) => sameText(unit.name, draft.purchaseUnit) && sameText(unit.name, purchaseUnitName(product)) && unit.grams === formatNumber(grams),
    )
  const inside = samePack ? openUnitChange(draft, draft.units, product, grams) : {}
  return {
    change: {
      ...inside,
      mercadonaProduct: product,
      mercadonaTouched: true,
      store: 'mercadona',
      ...(useProductName || draft.name.trim() === '' ? { name: product.name } : {}),
      ...(withFormat ? purchaseFormatChange(draft, product, grams) : {}),
    },
    notice: withFormat || inside.openUnit ? formatNoticeText(product, grams as number) : null,
  }
}

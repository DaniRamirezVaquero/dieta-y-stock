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

// Añade la unidad del producto (o actualiza la que ya tenga ese nombre) y la deja como unidad de compra.
export function purchaseFormatChange(draft: FoodDraft, product: MercadonaProduct, grams: number): Partial<FoodDraft> {
  const name = purchaseUnitName(product)
  const gramsText = formatNumber(grams)
  const sameName = (unit: FoodDraft['units'][number]) => unit.name.trim().toLowerCase() === name.toLowerCase()
  const units = draft.units.some(sameName)
    ? draft.units.map((unit) => (sameName(unit) ? { ...unit, name, grams: gramsText } : unit))
    : [...draft.units, { key: crypto.randomUUID(), name, grams: gramsText }]
  return { units, purchaseUnit: name, purchaseStepG: '' }
}

// Fase 34 B. «Al peso»: se pide en gramos y el producto vinculado queda como referencia, no como envase que fuerza la
// cantidad. Es lo mismo que tener un múltiplo de compra y ninguna unidad de compra (`purchaseFormat` lo respeta antes
// que el envase del producto), así que no hay campo nuevo ni migración.
export const isByWeight = (draft: Pick<FoodDraft, 'purchaseUnit' | 'purchaseStepG'>): boolean =>
  draft.purchaseUnit === '' && draft.purchaseStepG.trim() !== ''

// Pasa a «al peso» con el paso de su tienda (100 g en carnicería y frutería, 10 g en el resto) si no tenía uno.
export function byWeightChange(draft: Pick<FoodDraft, 'store' | 'purchaseStepG'>): Partial<FoodDraft> {
  const step = draft.purchaseStepG.trim() !== '' ? draft.purchaseStepG : String(DEFAULT_PURCHASE_STEP_G[draft.store])
  return { purchaseUnit: '', purchaseStepG: step }
}

export const formatNoticeText = (product: MercadonaProduct, grams: number) =>
  `Se compra por: ${purchaseUnitName(product)} (${formatNumber(grams)} g)`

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
  return {
    change: {
      mercadonaProduct: product,
      mercadonaTouched: true,
      store: 'mercadona',
      ...(useProductName || draft.name.trim() === '' ? { name: product.name } : {}),
      ...(withFormat ? purchaseFormatChange(draft, product, grams) : {}),
    },
    notice: withFormat ? formatNoticeText(product, grams) : null,
  }
}

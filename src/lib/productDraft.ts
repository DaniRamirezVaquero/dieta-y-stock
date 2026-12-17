import { UNIT_GRAMS_MAX } from '@/lib/amountLimits'
import type { FoodDraft } from '@/lib/foods'
import { productGrams, purchaseUnitName, type MercadonaProduct } from '@/lib/mercadonaFormat'
import { formatNumber } from '@/lib/nutrition'

// Con qué arranca la ficha de un alimento nuevo pedido desde un desplegable.
export type FoodPrefill = { name: string; product?: MercadonaProduct }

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
  const withFormat = draft.purchaseUnit === '' && grams !== null && formatBlocker(grams) === null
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

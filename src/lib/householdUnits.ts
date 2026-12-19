// Unidades de un producto de casa (fase 55b): se elige una del catálogo al crearlo y la cantidad a comprar va en ella.
// `key` es lo que se guarda (`foods.household_unit`); `plural` el texto de varias; `aliases`, lo que se reconoce al
// escribir («2 packs de agua», «1 litro»).
export type HouseholdUnit = { key: string; singular: string; plural: string; aliases: readonly string[] }

export const HOUSEHOLD_UNITS: readonly HouseholdUnit[] = [
  { key: 'ud', singular: 'ud', plural: 'uds', aliases: ['ud', 'uds', 'unidad', 'unidades'] },
  { key: 'pack', singular: 'pack', plural: 'packs', aliases: ['pack', 'packs', 'paquete', 'paquetes'] },
  { key: 'botella', singular: 'botella', plural: 'botellas', aliases: ['botella', 'botellas'] },
  { key: 'bolsa', singular: 'bolsa', plural: 'bolsas', aliases: ['bolsa', 'bolsas'] },
  { key: 'rollo', singular: 'rollo', plural: 'rollos', aliases: ['rollo', 'rollos'] },
  { key: 'caja', singular: 'caja', plural: 'cajas', aliases: ['caja', 'cajas'] },
  { key: 'bote', singular: 'bote', plural: 'botes', aliases: ['bote', 'botes'] },
  { key: 'kg', singular: 'kg', plural: 'kg', aliases: ['kg', 'kgs', 'kilo', 'kilos'] },
  { key: 'l', singular: 'l', plural: 'l', aliases: ['l', 'lt', 'litro', 'litros'] },
]

export const DEFAULT_HOUSEHOLD_UNIT = 'ud'

export const householdUnit = (key: string | null | undefined): HouseholdUnit | undefined =>
  HOUSEHOLD_UNITS.find((unit) => unit.key === key)

// La unidad que se reconoce con ese texto (sin distinguir mayúsculas), o undefined.
export function householdUnitByAlias(text: string): HouseholdUnit | undefined {
  const word = text.toLocaleLowerCase('es')
  return HOUSEHOLD_UNITS.find((unit) => unit.aliases.includes(word))
}

export type WantedQuantity = { quantity: number; unit: string }

// La cantidad a comprar de un producto de casa: la apuntada en su «hay / no hay» (que se recuerda al comprarlo, así la
// lista de la semana siguiente ya la trae) en la unidad del producto; null si no tiene cantidad.
export function wantedQuantity(
  unit: string | null | undefined,
  presence: { wantQty?: number | null } | undefined,
): WantedQuantity | null {
  const quantity = presence?.wantQty
  if (quantity == null || quantity <= 0) return null
  return { quantity, unit: householdUnit(unit)?.key ?? DEFAULT_HOUSEHOLD_UNIT }
}

// «2 packs», «1 botella», «0,5 l»: la cantidad con su unidad en singular o plural.
export function formatWanted({ quantity, unit }: WantedQuantity): string {
  const def = householdUnit(unit) ?? householdUnit(DEFAULT_HOUSEHOLD_UNIT)!
  const number = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(quantity)
  return `${number} ${quantity === 1 ? def.singular : def.plural}`
}

import type { FoodCategory, StoreKind, StorageLocation, FoodStockMode } from '@/lib/catalogLabels'
import { normalizeSearch } from '@/lib/text'

export type StockDefaultsInput = {
  name: string
  category: FoodCategory
  store: StoreKind
  location: StorageLocation
  household?: boolean
  product?: { approx: boolean } | null
}

export const FRIDGE_OPEN_DAYS = 4
export const RAW_MEAT_OPEN_DAYS = 2

const PACK_NAME_TERMS = [
  'leche',
  'bebida de',
  'kefir',
  'zumo',
  'salsa',
  'ketchup',
  'mayonesa',
  'mostaza',
  'alioli',
  'pesto',
  'vino',
  'gazpacho',
  'salmorejo',
]

function isPackName(name: string): boolean {
  const normalizedName = normalizeSearch(name)
  return normalizedName === 'pan' || normalizedName.startsWith('pan ') || PACK_NAME_TERMS.some((term) => normalizedName.includes(term))
}

// Básicos de despensa que se reconocen por el nombre: aceite, sal y especias. Los primeros valen con cualquier apellido
// («Aceite de oliva», «Sal marina»); las especias, solas o con su presentación, para no marcar un «Curry de pollo».
const STAPLE_PREFIXES = ['aceite', 'sal', 'especias', 'pimienta', 'pimenton']
const SPICES = [
  'oregano', 'comino', 'canela', 'curcuma', 'curry', 'nuez moscada', 'azafran', 'tomillo', 'romero', 'laurel', 'ajo',
  'cebolla',
]
const SPICE_FORM = /^ (en polvo|en rama|en hebras|molid[oa]|sec[oa])$/

export function isStapleName(name: string): boolean {
  const normalized = normalizeSearch(name)
  if (STAPLE_PREFIXES.some((term) => normalized === term || normalized.startsWith(`${term} `))) return true
  return SPICES.some((term) => {
    if (normalized === term) return term !== 'ajo' && term !== 'cebolla'
    return normalized.startsWith(term) && SPICE_FORM.test(normalized.slice(term.length))
  })
}

// «Lleva alcohol» (#473) por el nombre. Espejo de private.is_alcohol_name (migración 20270223120000).
const ALCOHOL_NAME = /^(vino|cerveza|sidra|cava|champan|vermut|licor|brandy|conac|ron|whisky|vodka|ginebra|tequila|jerez|oporto|sake|mirin)(?![a-z0-9])/
const NO_ALCOHOL = /sin alcohol|0[,.]0/

export function isAlcoholName(name: string): boolean {
  const normalized = normalizeSearch(name)
  return ALCOHOL_NAME.test(normalized) && !NO_ALCOHOL.test(normalized)
}

// Lo de la frutería queda fuera: unas hierbas frescas sí se compran cada vez.
export function proposeStaple(input: StockDefaultsInput): boolean {
  return !input.household && input.store !== 'greengrocer' && isStapleName(input.name)
}

export function proposeStockMode(input: StockDefaultsInput): FoodStockMode {
  if (input.household) return 'presence'
  if (input.product?.approx) return 'by_pack'
  if (input.category === 'protein') return 'weighed'
  if (isPackName(input.name)) return 'by_pack'
  if (input.category === 'carb') return 'weighed'
  if (input.store === 'greengrocer' && input.location !== 'freezer') return 'presence'
  return 'weighed'
}

export function proposeOpenDays(input: StockDefaultsInput): number | null {
  if (input.household || input.location !== 'fridge') return null
  if (isPackName(input.name)) return null
  if (input.category === 'protein' && input.store === 'butcher') return RAW_MEAT_OPEN_DAYS
  return FRIDGE_OPEN_DAYS
}

// «Dura en casa» (#280) de lo «hay / no hay»: días hasta revisarlo. La migración 20270219120000 usa la misma tabla.
const HOME_DAYS: Array<[number, string[]]> = [
  [4, ['lechuga', 'canonigo', 'rucula', 'espinaca', 'brote', 'champinon', 'seta', 'fresa', 'freson', 'frambuesa', 'arandano', 'cereza']],
  [5, ['platano']],
  [30, ['cebolla', 'cebolleta', 'ajo', 'patata', 'boniato']],
  [14, ['mandarina', 'naranja', 'manzana', 'limon', 'lima', 'zanahoria', 'puerro', 'col', 'repollo', 'calabaza']],
]
const FRESH_HOME_DAYS = 7

export function proposeHomeDays(input: StockDefaultsInput): number | null {
  if (input.household || input.location === 'freezer') return null
  if (input.store !== 'greengrocer' && input.location !== 'fridge') return null
  if (proposeStaple(input)) return null
  const name = normalizeSearch(input.name).replaceAll('ñ', 'n')
  const known = HOME_DAYS.find(([, terms]) => terms.some((term) => new RegExp(`^${term}(s|es)?( |$)`).test(name)))
  return known ? known[0] : FRESH_HOME_DAYS
}

const OPENED_IN_FRIDGE_TERMS = [
  'leche',
  'bebida',
  'nata',
  'tomate frito',
  'salsa',
  'mayonesa',
  'ketchup',
  'mostaza',
  'alioli',
  'pesto',
  'gazpacho',
  'salmorejo',
]

// A dónde va un envase al abrirse, para un alimento nuevo: la nevera si es leche o bebida vegetal, nata, tomate frito o una salsa en brik o bote y no se guarda ya en la nevera; si no, null (se queda donde está).
export function proposeOpenedLocation(input: StockDefaultsInput): StorageLocation | null {
  if (input.household || input.location === 'fridge') return null
  const name = normalizeSearch(input.name)
  return OPENED_IN_FRIDGE_TERMS.some((term) => name === term || name.startsWith(`${term} `)) ? 'fridge' : null
}

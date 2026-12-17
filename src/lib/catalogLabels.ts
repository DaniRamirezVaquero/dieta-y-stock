import type { Database } from '@/types/database'

type Enums = Database['public']['Enums']
export type FoodCategory = Enums['food_category']
export type StoreKind = Enums['store_kind']
export type StorageLocation = Enums['storage_location']
export type IngredientRole = Enums['ingredient_role']
export type QuantityBasis = Enums['quantity_basis']
export type FoodKeeping = Enums['food_keeping']
export type FoodStockMode = Enums['food_stock_mode']

export const CATEGORY_LABEL: Record<FoodCategory, string> = { protein: 'Proteína', carb: 'Hidrato', other: 'Otro' }
// Orden de los grupos en los selectores de alimentos.
export const CATEGORY_ORDER: FoodCategory[] = ['protein', 'carb', 'other']
export const STORE_LABEL: Record<StoreKind, string> = {
  greengrocer: 'Frutería',
  butcher: 'Carnicería',
  mercadona: 'Mercadona',
  other: 'Otra',
}
export const LOCATION_LABEL: Record<StorageLocation, string> = {
  pantry: 'Despensa',
  fridge: 'Nevera',
  freezer: 'Congelador',
}
export const ROLE_LABEL: Record<IngredientRole, string> = {
  main_protein: 'Proteína principal',
  main_carb: 'Hidrato principal',
  peripheral: 'Periférico',
  staple: 'Básico de despensa',
}
export const KEEPING_LABEL: Record<FoodKeeping, string> = {
  freezes: 'Se congela',
  keeps: 'No se congela, aguanta',
  weekly: 'Se compra en su semana',
}
export const STOCK_MODE_LABEL: Record<FoodStockMode, string> = {
  weighed: 'Se pesa',
  by_pack: 'A ojo, por envase',
  presence: 'A ojo, hay o no hay',
}
export const STOCK_MODE_HINT: Record<FoodStockMode, string> = {
  weighed: 'Al confirmar una comida se resta del stock lo que habéis comido.',
  by_pack: 'Cuenta en los macros y en la compra, pero no resta al confirmar: el envase baja con «Se acabó» en Stock.',
  presence: 'Cuenta en los macros y en la compra, sin cantidad en casa: solo hay o no hay. Si tienes envases, queda apuntado que hay.',
}
export const BASIS_LABEL: Record<QuantityBasis, string> = { serving: 'Por ración', batch: 'Por tanda' }

export const options = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }))

// Tipo de alimento que se espera de una principal (proteína o hidrato); el resto de papeles, otro.
export const categoryForRole = (role: IngredientRole): FoodCategory =>
  role === 'main_protein' ? 'protein' : role === 'main_carb' ? 'carb' : 'other'

import type { FoodCategory, FoodKeeping, StorageLocation, StoreKind } from '@/lib/catalogLabels'
import type { FoodDraft } from '@/lib/foods'
import { kcalFromMacros, parseDecimal, type Macros } from '@/lib/nutrition'

const PROTEIN_MIN_G = 15
const PROTEIN_MIN_SHARE = 0.4
const CARBS_MIN_G = 40
const CARBS_MIN_SHARE = 0.5
// Con menos hidratos que esto, el reparto de kcal no basta: un tomate (3,5 g) no es un hidrato; una patata (17 g), sí.
const CARBS_SHARE_MIN_G = 15
// Calorías por gramo de proteína y de hidrato.
const KCAL_PER_G = 4

// Los cuatro macros escritos y válidos; null si falta alguno o no son un número.
export function draftMacros(draft: Pick<FoodDraft, 'kcal' | 'protein' | 'carbs' | 'fat'>): Macros | null {
  const [kcal, protein, carbs, fat] = [draft.kcal, draft.protein, draft.carbs, draft.fat].map(parseDecimal)
  if (kcal === null || protein === null || carbs === null || fat === null) return null
  return kcal + protein + carbs + fat > 0 ? { kcal, protein, carbs, fat } : null
}

// Tipo que sugieren los macros por 100 g: proteína o hidrato si destaca; null si no hay una conclusión clara.
export function suggestCategory({ kcal, protein, carbs, fat }: Macros): FoodCategory | null {
  const total = kcal > 0 ? kcal : kcalFromMacros({ protein, carbs, fat })
  if (total <= 0) return null
  if (protein >= PROTEIN_MIN_G && (protein * KCAL_PER_G) / total >= PROTEIN_MIN_SHARE) return 'protein'
  if (carbs >= CARBS_MIN_G || (carbs >= CARBS_SHARE_MIN_G && (carbs * KCAL_PER_G) / total >= CARBS_MIN_SHARE)) return 'carb'
  return null
}

// Dónde se guarda lo que sugieren su tipo y su tienda: la nevera para proteínas y carnicería o frutería; null si no hay.
export function suggestLocation(category: FoodCategory, store: StoreKind): StorageLocation | null {
  return category === 'protein' || store === 'butcher' || store === 'greengrocer' ? 'fridge' : null
}

// Conservación que sugiere la tienda: lo de la frutería se compra en su semana y lo de la carnicería se congela.
export function suggestKeeping(store: StoreKind): FoodKeeping | null {
  if (store === 'greengrocer') return 'weekly'
  return store === 'butcher' ? 'freezes' : null
}

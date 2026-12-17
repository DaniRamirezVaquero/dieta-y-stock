import { SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import type { Food } from '@/lib/foods'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// Fase 34 C. Un alimento tiene un producto preferido (`mercadonaProduct`, el que fija el envase) y los que también
// sirven (`extraProducts`): una variante de otra marca cuenta como el mismo alimento.
export const foodProducts = (food: Pick<Food, 'mercadonaProduct' | 'extraProducts'>): MercadonaProduct[] => [
  ...(food.mercadonaProduct ? [food.mercadonaProduct] : []),
  ...(food.extraProducts ?? []),
]

export const foodHasProduct = (food: Pick<Food, 'mercadonaProduct' | 'extraProducts'> | undefined, productId: string): boolean =>
  food !== undefined && foodProducts(food).some((product) => product.id === productId)

export async function addFoodProduct(householdId: string, foodId: string, productId: string): Promise<Result<null>> {
  const { error } = await supabase
    .from('food_products')
    .insert({ household_id: householdId, food_id: foodId, product_id: productId })
  // Ya estaba (otro miembro lo acaba de añadir): es lo mismo que haberlo añadido.
  if (error && error.code !== '23505') return failure(catalogErrorMessage(error, SAVE_FAILED))
  return { data: null, error: null }
}

export async function removeFoodProduct(householdId: string, foodId: string, productId: string): Promise<Result<null>> {
  const { error } = await supabase
    .from('food_products')
    .delete()
    .eq('household_id', householdId)
    .eq('food_id', foodId)
    .eq('product_id', productId)
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  return { data: null, error: null }
}


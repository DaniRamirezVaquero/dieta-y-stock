import { catalogErrorMessage, SAVE_FAILED } from '@/lib/catalogErrors'
import { parseDecimal } from '@/lib/decimal'
import { parseAmount } from '@/lib/fractions'
import type { MealType } from '@/lib/dietLabels'
import { LIGHT_MEALS } from '@/lib/dietOptions'
import type { Diet, DietSlot } from '@/lib/diets'
import type { Food } from '@/lib/foods'
import { failure, success, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

export const OWN_NAME_MAX = 120
export const OWN_ITEMS_MAX = 12
const AMOUNT_MIN = 0.01
const AMOUNT_MAX = 9999.99

// Un plato o un alimento elegido en el formulario ('' = sin elegir todavía).
export type OwnTarget = '' | `dish:${string}` | `food:${string}`
export type OwnItemDraft = { key: string; target: OwnTarget; amount: string; unitId: string }
export type OwnOptionDraft = { name: string; allDays: boolean; items: OwnItemDraft[] }
export type OwnItemInput = { dishId: string } | { foodId: string; amount: number | null; unitId: string | null }
export type OwnOptionInput = { name: string; allDays: boolean; items: OwnItemInput[] }

// En las comidas ligeras se tienen varias opciones y se elige cada día; en comida y cena, lo normal es una por día.
export const defaultAllDays = (meal: MealType): boolean => LIGHT_MEALS.includes(meal)

const mealSlots = (diet: Diet, meal: MealType) => diet.slots.filter((slot) => slot.meal === meal && !slot.isFree)

// «Todos los días» frente a «solo este» solo se pregunta si esa comida tiene varios días en la dieta.
export const hasDayChoice = (diet: Diet, slot: DietSlot): boolean =>
  slot.week !== null && mealSlots(diet, slot.meal).length > 1

// El all_days que se manda: lo elegido si se pregunta. Desde el bloque de «todos los días» no se pregunta y va
// también a los días con bloque propio.
export const appliesToAllDays = (diet: Diet, slot: DietSlot, picked: boolean): boolean =>
  slot.week === null || (picked && hasDayChoice(diet, slot))

// En cuántos días con bloque propio quedará con «todos los días».
export const targetCount = (diet: Diet, slot: DietSlot): number => mealSlots(diet, slot.meal).length

export const itemField = (key: string) => `item:${key}`

// Cantidad de un alimento: vacía = sin cantidad.
function parseItem(item: OwnItemDraft, foods: Map<string, Food>): Result<OwnItemInput> {
  const field = itemField(item.key)
  const [kind, id] = item.target.split(':')
  if (!id) return failure('Elige un plato o un alimento.', field)
  if (kind === 'dish') return success({ dishId: id })

  const food = foods.get(id)
  if (!food) return failure('Ese alimento ya no existe. Elige otro.', field)
  if (item.amount.trim() === '') return success({ foodId: id, amount: null, unitId: null })
  const unitId = food.units.some((unit) => unit.id === item.unitId) ? item.unitId : null
  // En una unidad casera se admiten fracciones («½», «1 1/2»); en gramos, decimales.
  const amount = unitId === null ? parseDecimal(item.amount) : parseAmount(item.amount)
  if (amount === null || amount < AMOUNT_MIN || amount > AMOUNT_MAX) {
    return failure(`Escribe una cantidad mayor que 0 para «${food.name}», o déjala vacía.`, field)
  }
  return success({ foodId: id, amount, unitId })
}

// El primer error, con su campo ('name', 'items' o 'item:<key>') para llevar allí el foco.
export function validateOwnOption(draft: OwnOptionDraft, foods: Food[]): Result<OwnOptionInput> {
  const name = draft.name.trim()
  if (name === '') return failure('Ponle un nombre a la opción.', 'name')
  if (name.length > OWN_NAME_MAX) return failure(`El nombre no puede pasar de ${OWN_NAME_MAX} letras.`, 'name')
  if (draft.items.length === 0) return failure('Añade al menos un plato o un alimento.', 'items')
  if (draft.items.length > OWN_ITEMS_MAX) return failure(`Como mucho ${OWN_ITEMS_MAX} platos o alimentos.`, 'items')

  const byId = new Map(foods.map((food) => [food.id, food]))
  const items: OwnItemInput[] = []
  for (const item of draft.items) {
    const parsed = parseItem(item, byId)
    if (parsed.error) return parsed
    items.push(parsed.data)
  }
  return success({ name, allDays: draft.allDays, items })
}

// Crea la opción en la dieta (y en los demás días si allDays); devuelve la del bloque pedido.
export async function addOwnOption(
  householdId: string,
  slotId: string,
  input: OwnOptionInput,
): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('add_own_option', {
    hid: householdId,
    slot: slotId,
    all_days: input.allDays,
    name: input.name,
    description: '',
    items: input.items.map((item) =>
      'dishId' in item
        ? { dish_id: item.dishId }
        : { food_id: item.foodId, amount: item.amount, unit_id: item.unitId },
    ),
  })
  if (error || !data) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return success(data)
}

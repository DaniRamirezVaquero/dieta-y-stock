import { catalogErrorMessage, DELETE_FAILED, LOAD_FAILED, SAVE_FAILED } from '@/lib/catalogErrors'
import { parseDecimal } from '@/lib/decimal'
import { formatQuarter, parseAmount } from '@/lib/fractions'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { LIGHT_MEALS } from '@/lib/dietOptions'
import type { Diet, DietSlot, MainItemRole } from '@/lib/diets'
import { isMainRole, type Dish } from '@/lib/dishes'
import type { Food } from '@/lib/foods'
import { failure, success, type Failure, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

export const OWN_NAME_MAX = 120
export const OWN_ITEMS_MAX = 12
// Código del error de la base cuando ya hay una propia con ese nombre en esa comida.
export const DUPLICATE_OWN = 'duplicate_own_option'
const AMOUNT_MIN = 0.01
const AMOUNT_MAX = 9999.99

// Un plato o un alimento elegido en el formulario ('' = sin elegir todavía).
export type OwnTarget = '' | `dish:${string}` | `food:${string}`
// `kind`: qué se está eligiendo mientras la fila está vacía (el botón con el que se añadió).
// `role`: papel de un alimento suelto en comidas ligeras; sin él es «Fijo» (cantidad opcional).
export type OwnItemDraft = {
  key: string
  target: OwnTarget
  amount: string
  unitId: string
  kind?: 'dish' | 'food'
  role?: MainItemRole
}
// `lightDinner`: «Sirve como cena ligera» (solo cenas); sin indicarlo, se queda como está.
export type OwnOptionDraft = { name: string; allDays: boolean; items: OwnItemDraft[]; lightDinner?: boolean }
export type OwnItemInput =
  | { dishId: string }
  | { foodId: string; amount: number | null; unitId: string | null; mainRole?: MainItemRole }
export type OwnOptionInput = { name: string; description?: string; allDays: boolean; items: OwnItemInput[]; lightDinner?: boolean }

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
  // Con papel, la cantidad la calcula la app.
  if (item.role) return success({ foodId: id, amount: null, unitId: null, mainRole: item.role })
  if (item.amount.trim() === '') return success({ foodId: id, amount: null, unitId: null })
  const unitId = food.units.some((unit) => unit.id === item.unitId) ? item.unitId : null
  // En una unidad casera se admiten fracciones («½», «1 1/2»); en gramos, decimales.
  const amount = unitId === null ? parseDecimal(item.amount) : parseAmount(item.amount)
  if (amount === null || amount < AMOUNT_MIN || amount > AMOUNT_MAX) {
    return failure(`Escribe una cantidad mayor que 0 para «${food.name}», o déjala vacía.`, field)
  }
  return success({ foodId: id, amount, unitId })
}

// En almuerzo y cena no se añaden alimentos sueltos y la opción necesita proteína e hidrato principales.
export const requiresMains = (meal: MealType): boolean => !LIGHT_MEALS.includes(meal)

export type MissingMains = { protein: boolean; carb: boolean }

// Qué principal falta entre todos los platos de la opción (pueden venir de platos distintos).
export function missingMains(items: OwnItemDraft[], dishes: readonly Dish[]): MissingMains {
  const chosen = new Set(items.map((item) => item.target))
  const roles = new Set(
    dishes
      .filter((dish) => chosen.has(`dish:${dish.id}`))
      .flatMap((dish) => dish.ingredients.map((ingredient) => ingredient.role))
      .filter(isMainRole),
  )
  return { protein: !roles.has('main_protein'), carb: !roles.has('main_carb') }
}

export const missingMainsText = ({ protein, carb }: MissingMains): string =>
  protein && carb
    ? 'la proteína y el hidrato principales'
    : protein
      ? 'la proteína principal'
      : 'el hidrato principal'

// La regla de almuerzo y cena. `keptKeys`: los alimentos sueltos que la opción ya tenía (se pueden conservar o quitar).
export type MainsRule = { meal: MealType; dishes: readonly Dish[]; keptKeys: ReadonlySet<string> }

function mainsFailure(items: OwnItemDraft[], rule: MainsRule): Failure | null {
  const loose = items.find((item) => item.target.startsWith('food:') && !rule.keptKeys.has(item.key))
  if (loose) {
    const where = rule.meal === 'lunch' ? 'En el almuerzo' : 'En la cena'
    return failure(`${where} no se añaden alimentos sueltos: quítalo y elige o crea un plato.`, itemField(loose.key))
  }
  const missing = missingMains(items, rule.dishes)
  if (!missing.protein && !missing.carb) return null
  const dish = items.find((item) => item.target.startsWith('dish:'))
  return failure(
    dish ? `A la opción le falta ${missingMainsText(missing)}.` : 'Añade un plato con proteína e hidrato principales.',
    dish ? itemField(dish.key) : 'items',
  )
}

// El primer error, con su campo ('name', 'items' o 'item:<key>') para llevar allí el foco.
export function validateOwnOption(draft: OwnOptionDraft, foods: Food[], rule?: MainsRule): Result<OwnOptionInput> {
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
  const broken = rule && mainsFailure(draft.items, rule)
  if (broken) return broken
  return success({ name, allDays: draft.allDays, items, ...(draft.lightDinner === undefined ? {} : { lightDinner: draft.lightDinner }) })
}

const rpcItems = (items: OwnItemInput[]) =>
  items.map((item) =>
    'dishId' in item
      ? { dish_id: item.dishId }
      : {
          food_id: item.foodId,
          amount: item.amount,
          unit_id: item.unitId,
          ...(item.mainRole ? { main_role: item.mainRole } : {}),
        },
  )

// Un error de las RPC de opciones propias. En un duplicado (`duplicate_own_option`) trae `duplicateOf`: el id de la
// opción de la casa que ya existe con ese nombre en esa comida (va en el DETAIL del error de Postgres), para ofrecer
// usarla o editarla en vez de crear otra. Sigue siendo un `Failure` normal.
export type OwnFailure = Failure & { error: { duplicateOf?: string } }
export type OwnResult<T> = Result<T> | OwnFailure

type RpcError = { message?: string; code?: string; details?: string | null } | null

function ownFailure(error: RpcError): OwnFailure {
  const base = failure(catalogErrorMessage(error, SAVE_FAILED), error?.message?.includes(DUPLICATE_OWN) ? 'name' : undefined)
  const existing = error?.message?.includes(DUPLICATE_OWN) ? (error.details ?? '').trim() : ''
  return existing ? { ...base, error: { ...base.error, duplicateOf: existing } } : base
}

// El id de la opción propia que ya existe, si el fallo fue un duplicado.
export const duplicateOf = <T,>(result: OwnResult<T>): string | null =>
  result.error && 'duplicateOf' in result.error ? (result.error.duplicateOf ?? null) : null

// Crea la opción en la dieta (y en los demás días si allDays); devuelve la del bloque pedido. Crea (o falla si ya
// existe) la opción propia de la casa y la lleva a la dieta de ese bloque: `createOwnOption` es lo mismo con más datos.
export async function addOwnOption(
  householdId: string,
  slotId: string,
  input: OwnOptionInput,
): Promise<OwnResult<string>> {
  const { data, error } = await supabase.rpc('add_own_option', {
    hid: householdId,
    slot: slotId,
    all_days: input.allDays,
    name: input.name,
    description: input.description ?? '',
    items: rpcItems(input.items),
  })
  if (error || !data) return ownFailure(error)
  markPlanChanged()
  return success(data)
}

// ── Opciones propias de la casa (fase 67): perduran entre dietas ─────────────────────────────────────────────────

export type OwnOptionItem = {
  id: string
  dishId: string | null
  foodId: string | null
  // Nombre del plato o alimento.
  name: string
  amount: number | null
  unitId: string | null
  unitName: string | null
  unitGrams: number | null
  mainRole?: MainItemRole
}
// Una opción propia de la casa: de una comida, no de una dieta ni de un bloque.
export type OwnOption = {
  id: string
  meal: MealType
  name: string
  description: string | null
  items: OwnOptionItem[]
  createdAt: string
  updatedAt: string
  lightDinner?: boolean
}

// Nombre normalizado: lo que decide si dos opciones propias son la misma (casa + comida + esto). Igual que
// `private.own_name_key` en SQL (supabase/migrations/*_own_options_house.sql): sin mayúsculas, tildes (solo las de
// esta tabla) ni espacios de más. Si cambias uno, cambia el otro.
const ACCENTED = 'ÁÀÂÄáàâäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖóòôöÚÙÛÜúùûüÑñÇç'
const PLAIN = 'AAAAaaaaEEEEeeeeIIIIiiiiOOOOooooUUUUuuuuNnCc'
export const ownNameKey = (name: string): string =>
  [...name.normalize('NFC').trim().replace(/\s+/g, ' ')]
    .map((char) => {
      const at = ACCENTED.indexOf(char)
      return at === -1 ? char : PLAIN[at]
    })
    .join('')
    .toLowerCase()

// La opción propia que ya tiene ese nombre en esa comida (aviso previo; la base lo decide al guardar). `exceptId`:
// la que se está editando.
export function findDuplicateOwn(
  options: OwnOption[],
  meal: MealType,
  name: string,
  exceptId?: string,
): OwnOption | null {
  const key = ownNameKey(name)
  if (key === '') return null
  return options.find((option) => option.meal === meal && option.id !== exceptId && ownNameKey(option.name) === key) ?? null
}

type OwnRow = {
  id: string
  meal: MealType
  name: string
  description: string | null
  created_at: string
  updated_at: string
  light_dinner?: boolean
  own_option_items: Array<{
    id: string
    position: number
    amount: number | null
    unit_id: string | null
    dish_id: string | null
    food_id: string | null
    main_role?: MainItemRole | null
    dishes: { name: string } | null
    foods: { name: string } | null
    food_units: { name: string; grams: number } | null
  }>
}

const OWN_COLUMNS =
  'id, meal, name, description, created_at, updated_at, light_dinner, own_option_items(id, position, amount, unit_id, dish_id, food_id, main_role, dishes(name), foods(name), food_units(name, grams))'

const toOwnOption = (row: OwnRow): OwnOption => ({
  id: row.id,
  meal: row.meal,
  name: row.name,
  description: row.description,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  ...(row.light_dinner ? { lightDinner: true } : {}),
  items: [...row.own_option_items]
    .sort((a, b) => a.position - b.position)
    .map((item) => ({
      id: item.id,
      dishId: item.dish_id,
      foodId: item.food_id,
      name: item.dishes?.name ?? item.foods?.name ?? '',
      amount: item.amount,
      unitId: item.unit_id,
      unitName: item.food_units?.name ?? null,
      unitGrams: item.food_units?.grams ?? null,
      ...(item.main_role ? { mainRole: item.main_role } : {}),
    })),
})

// Todas las opciones propias de la casa, por comida (en el orden del día) y nombre.
export async function fetchOwnOptions(householdId: string): Promise<Result<OwnOption[]>> {
  const { data, error } = await supabase.from('own_options').select(OWN_COLUMNS).eq('household_id', householdId)
  if (error) return failure(catalogErrorMessage(error, LOAD_FAILED))
  const options = (data as unknown as OwnRow[]).map(toOwnOption)
  return success(
    options.sort(
      (a, b) => MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal) || a.name.localeCompare(b.name, 'es'),
    ),
  )
}

// Lo que se crea con `createOwnOption`: dónde se lleva a la dieta. Con `slotId`, a ese bloque (y a todos los de esa
// comida con `allDays`); sin él, a la dieta vigente. La opción de la casa existe igual aunque la dieta no tenga esa comida.
export type OwnPlacement = { slotId?: string; allDays?: boolean }

// La marca va aparte de las RPC (la RLS de la casa deja escribirla).
async function saveLightDinner(householdId: string, ownId: string, value: boolean): Promise<OwnFailure | null> {
  const { error } = await supabase.from('own_options').update({ light_dinner: value }).eq('household_id', householdId).eq('id', ownId)
  return error ? ownFailure(error) : null
}

// Crea la opción propia de la casa. `id`: la opción de la casa; `optionId`: su fila en el bloque pedido (la que se
// elige en «Plan»), o null si no se pidió bloque. Un duplicado falla con `duplicateOf` (ver `duplicateOf`).
export async function createOwnOption(
  householdId: string,
  meal: MealType,
  input: Omit<OwnOptionInput, 'allDays'>,
  placement: OwnPlacement = {},
): Promise<OwnResult<{ id: string; optionId: string | null }>> {
  const { data, error } = await supabase.rpc('create_own_option', {
    hid: householdId,
    for_meal: meal,
    name: input.name,
    description: input.description ?? '',
    items: rpcItems(input.items),
    ...(placement.slotId ? { slot: placement.slotId, all_days: placement.allDays ?? false } : {}),
  })
  const created = data as { id?: string; option_id?: string | null } | null
  if (error || !created?.id) return ownFailure(error)
  const unmarked = input.lightDinner && meal === 'dinner' ? await saveLightDinner(householdId, created.id, true) : null
  markPlanChanged()
  if (unmarked) return unmarked
  return success({ id: created.id, optionId: created.option_id ?? null })
}

// Edita nombre, descripción y elementos (la comida no cambia). Se refleja en las dietas vigentes y futuras; las
// terminadas se quedan como estaban.
export async function updateOwnOption(
  householdId: string,
  ownId: string,
  input: Omit<OwnOptionInput, 'allDays'>,
): Promise<OwnResult<null>> {
  const { error } = await supabase.rpc('update_own_option', {
    hid: householdId,
    own_id: ownId,
    name: input.name,
    description: input.description ?? '',
    items: rpcItems(input.items),
  })
  if (error) return ownFailure(error)
  const unmarked = input.lightDinner === undefined ? null : await saveLightDinner(householdId, ownId, input.lightDinner)
  markPlanChanged()
  if (unmarked) return unmarked
  return success(null)
}

// Borra la opción propia: sale de las opciones futuras y de la dieta vigente sin tocar lo ya comido ni el plan pasado.
// La UI pide confirmación antes.
export async function deleteOwnOption(householdId: string, ownId: string): Promise<Result<null>> {
  const { error } = await supabase.rpc('delete_own_option', { hid: householdId, own_id: ownId })
  if (error) return failure(catalogErrorMessage(error, DELETE_FAILED))
  markPlanChanged()
  return success(null)
}

// De una opción de la casa al borrador del formulario (editar). `newKey` da la clave de cada fila.
export function ownOptionDraft(option: OwnOption, newKey: () => string, allDays = false): OwnOptionDraft {
  return {
    name: option.name,
    allDays,
    ...(option.lightDinner ? { lightDinner: true } : {}),
    items: option.items.map((item) => ({
      key: newKey(),
      target: item.dishId ? `dish:${item.dishId}` : `food:${item.foodId ?? ''}`,
      amount: item.amount === null ? '' : (formatQuarter(item.amount) ?? String(item.amount)),
      unitId: item.unitId ?? '',
      ...(item.mainRole ? { role: item.mainRole } : {}),
    })),
  }
}

import type { IngredientRole, QuantityBasis } from '@/lib/catalogLabels'
import { DELETE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { PORTION_RANGE_MAX_G } from '@/lib/dishRange'
import { DISH_STEPS_MAX, DISH_STEP_MAX_LENGTH } from '@/lib/dishSteps'
import type { Food } from '@/lib/foods'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import { pluralizeUnit } from '@/lib/text'
import type { Json } from '@/types/database'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { PREP_MAX_LENGTH } from '@/lib/dishPrep'

export type DishIngredient = {
  id: string
  foodId: string
  foodName: string
  role: IngredientRole
  amount: number | null
  unitId: string | null
  unitName: string | null
  unitGrams: number | null
  basis: QuantityBasis | null
  countsKcal: boolean
  // % del macro del plato (proteína o hidrato) que aporta; 100 salvo con varias principales del mismo tipo.
  share: number
  // Rango por ración en gramos del alimento (solo principales); null = sin rango.
  minAmount: number | null
  maxAmount: number | null
  // Corte o preparación en este plato («en filetes»); null si no se guardó.
  prep: string | null
  // Issue 244: nombre del alimento al que sustituye, en la versión de quien no lo come (foodExclusions.ts).
  replaces?: string
}

// Plato de proporción fija (fase 53 C): la receta es una unidad. `referenceG` = gramos de su única principal tal como
// está escrita la receta (los periféricos por ración son para esos gramos); `minTotalG`/`maxTotalG` = ración total
// por persona (principal + periféricos que escalan), null = sin límite por ese lado.
export type DishProportion = { referenceG: number; minTotalG: number | null; maxTotalG: number | null }

export type Dish = {
  id: string
  name: string
  batchFriendly: boolean
  proportion?: DishProportion | null
  fridgeDays: number
  steps: string[]
  ingredients: DishIngredient[]
}

// Unidad en la que se escribe el rango por ración (la de ración del alimento, p. ej. huevo); null = gramos.
// `grams` es una foto de los gramos de la unidad al elegirla: al reabrir el plato se recalcula con los actuales.
export type RangeUnit = { id: string; name: string; grams: number }

export type IngredientDraft = {
  key: string
  foodId: string
  role: IngredientRole
  amount: string
  unitId: string
  basis: QuantityBasis
  countsKcal: boolean
  share: string
  // Mínimo y máximo por ración, escritos en `rangeUnit` (gramos si es null). El nombre se conserva por historia.
  minG: string
  maxG: string
  rangeUnit: RangeUnit | null
  // Corte o preparación («en filetes»), opcional; vacío = ninguno.
  prep: string
}

export { PREP_MAX_LENGTH }

export type DishDraft = {
  id?: string
  name: string
  batchFriendly: boolean
  // Proporción fija (fase 53 C); los números van como texto del formulario. Con `fixedProportion` en false se ignoran.
  fixedProportion?: boolean
  referenceG?: string
  totalMinG?: string
  totalMaxG?: string
  fridgeDays: string
  steps: string[]
  ingredients: IngredientDraft[]
}

export type SaveDishInput = { dish: Json; ingredients: Json }

// Campos del formulario a los que puede apuntar un error de validación.
export type DishField = 'name' | 'fridgeDays' | 'ingredients' | 'steps' | 'proportion'

const DISH_NAME_MAX = 80
const FRIDGE_DAYS_MIN = 1
const FRIDGE_DAYS_MAX = 14
const DEFAULT_FRIDGE_DAYS = 3
const SUMMARY_MAIN_COUNT = 2
const SHARE_TOTAL = 100
const SHARE_TOLERANCE = 0.5
const SHARE_MIN = 1
const PORTION_RANGE_TOTAL_MAX_G = 2000
const MAIN_ROLES = ['main_protein', 'main_carb'] as const satisfies readonly IngredientRole[]
// «Los porcentajes de la proteína principal suman…»
const SHARE_OF: Record<(typeof MAIN_ROLES)[number], string> = { main_protein: 'de la proteína', main_carb: 'del hidrato' }
const GONE_MESSAGE = 'Ya no existe. Vuelve a la lista y recarga.'

const DISH_COLUMNS =
  'id, name, batch_friendly, fixed_proportion, reference_g, total_min_g, total_max_g, fridge_days, steps, dish_ingredients(id, food_id, role, amount, unit_id, basis, counts_kcal, share_pct, min_amount, max_amount, prep, position, foods(name), food_units(name, grams))'

type DishRow = {
  id: string
  name: string
  batch_friendly: boolean
  fixed_proportion: boolean
  reference_g: number | null
  total_min_g: number | null
  total_max_g: number | null
  fridge_days: number
  steps: string[]
  dish_ingredients: Array<{
    id: string
    food_id: string
    role: IngredientRole
    amount: number | null
    unit_id: string | null
    basis: QuantityBasis | null
    counts_kcal: boolean
    share_pct: number
    min_amount: number | null
    max_amount: number | null
    prep: string | null
    position: number
    foods: { name: string } | null
    food_units: { name: string; grams: number } | null
  }>
}

function toDish(row: DishRow): Dish {
  return {
    id: row.id,
    name: row.name,
    batchFriendly: row.batch_friendly,
    proportion:
      row.fixed_proportion && row.reference_g !== null
        ? { referenceG: row.reference_g, minTotalG: row.total_min_g, maxTotalG: row.total_max_g }
        : null,
    fridgeDays: row.fridge_days,
    steps: row.steps,
    ingredients: [...row.dish_ingredients]
      .sort((a, b) => a.position - b.position)
      .map((item) => ({
        id: item.id,
        foodId: item.food_id,
        foodName: item.foods?.name ?? '',
        role: item.role,
        amount: item.amount,
        unitId: item.unit_id,
        unitName: item.food_units?.name ?? null,
        unitGrams: item.food_units?.grams ?? null,
        basis: item.basis,
        countsKcal: item.counts_kcal,
        share: item.share_pct,
        minAmount: item.min_amount,
        maxAmount: item.max_amount,
        prep: item.prep,
      })),
  }
}

export async function fetchDishes(householdId: string): Promise<Result<Dish[]>> {
  const { data, error } = await supabase
    .from('dishes')
    .select(DISH_COLUMNS)
    .eq('household_id', householdId)
    .order('name')

  if (error) return failure(error.message)
  return { data: (data as unknown as DishRow[]).map(toDish), error: null }
}

export async function fetchDish(dishId: string): Promise<Result<Dish | null>> {
  const { data, error } = await supabase.from('dishes').select(DISH_COLUMNS).eq('id', dishId).maybeSingle()

  if (error) return failure(error.message)
  return { data: data ? toDish(data as unknown as DishRow) : null, error: null }
}

// 'Pechuga de pollo · Lentejas · 4 más': principales primero; sin principales, los dos primeros.
// Con varias principales del mismo tipo cada una lleva su %: «Huevo 40 % · Gambas 60 % · 2 más».
export function summarizeDish(dish: Dish): string {
  const mains = dish.ingredients.filter((i) => isMainRole(i.role))
  const shown = mains.length > 0 ? mains : dish.ingredients.slice(0, SUMMARY_MAIN_COUNT)
  const rest = dish.ingredients.length - shown.length
  const parts = shown.map((i) =>
    isMainRole(i.role) && mains.filter((main) => main.role === i.role).length > 1
      ? `${i.foodName} ${formatNumber(i.share)} %`
      : i.foodName,
  )
  if (rest > 0) parts.push(`${rest} más`)
  return parts.join(' · ')
}

export const isMainRole = (role: IngredientRole): boolean => role === 'main_protein' || role === 'main_carb'

// Reparto a partes iguales con dos decimales; el último se lleva el resto para que sumen exactamente 100.
export function evenShares(count: number): number[] {
  if (count <= 1) return [SHARE_TOTAL]
  const each = Math.floor((SHARE_TOTAL * 100) / count) / 100
  const last = Math.round((SHARE_TOTAL - each * (count - 1)) * 100) / 100
  return Array.from({ length: count }, (_, index) => (index === count - 1 ? last : each))
}

const shareText = (value: number) => String(value).replace('.', ',')

// Reparte a partes iguales entre las principales de ese papel (o de los dos si no se indica); una sola vale 100.
export function splitSharesEvenly(ingredients: IngredientDraft[], role?: IngredientRole): IngredientDraft[] {
  const roles = role ? [role] : MAIN_ROLES
  let next = ingredients
  for (const target of roles) {
    const group = next.filter((item) => item.role === target)
    const shares = evenShares(group.length)
    let position = 0
    next = next.map((item) => (item.role === target ? { ...item, share: shareText(shares[position++]) } : item))
  }
  return next
}

const sharesAddUp = (group: IngredientDraft[]): boolean => {
  const values = group.map((item) => parseDecimal(item.share))
  if (values.some((value) => value === null)) return false
  return Math.abs(values.reduce<number>((sum, value) => sum + (value ?? 0), 0) - SHARE_TOTAL) <= SHARE_TOLERANCE
}

// Al añadir, quitar o cambiar el papel de una principal: si los % de un tipo dejan de sumar 100, se repartieron de nuevo.
export function rebalanceShares(ingredients: IngredientDraft[]): IngredientDraft[] {
  return MAIN_ROLES.reduce((current, role) => {
    const group = current.filter((item) => item.role === role)
    return group.length === 0 || sharesAddUp(group) ? current : splitSharesEvenly(current, role)
  }, ingredients)
}

export function emptyDishDraft(): DishDraft {
  return { name: '', batchFriendly: false, fridgeDays: String(DEFAULT_FRIDGE_DAYS), steps: [], ingredients: [] }
}

export function newIngredientDraft(): IngredientDraft {
  return {
    key: crypto.randomUUID(),
    foodId: '',
    role: 'peripheral',
    amount: '',
    unitId: '',
    basis: 'serving',
    countsKcal: true,
    share: String(SHARE_TOTAL),
    minG: '',
    maxG: '',
    rangeUnit: null,
    prep: '',
  }
}

const RANGE_GRAMS_DECIMALS = 1
const RANGE_UNIT_DECIMALS = 2

const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

// Unidad de ración del alimento (huevo…), o null si se come por gramos.
export function portionRangeUnit(food: Food | undefined): RangeUnit | null {
  if (!food?.portionUnitId) return null
  const unit = food.units.find((candidate) => candidate.id === food.portionUnitId)
  // Una unidad sin gramos no sirve para escribir el rango (dividir entre 0).
  return unit && unit.grams > 0 ? { id: unit.id, name: unit.name, grams: unit.grams } : null
}

const GRAMS_EPSILON = 0.05

// ¿Cabe el rango en esa unidad sin perder gramos? Cada extremo escrito debe dar un número de unidades con
// 2 decimales que vuelva a los mismos gramos (100 g con unidad de 55 g daría 1,82 → 100,1 g: no cabe).
function fitsInUnit(item: IngredientDraft, unit: RangeUnit): boolean {
  return [item.minG, item.maxG].every((text) => {
    const value = parseDecimal(text)
    if (value === null) return true
    return Math.abs(roundTo(value / unit.grams, RANGE_UNIT_DECIMALS) * unit.grams - value) < GRAMS_EPSILON
  })
}

// Cambia la unidad del rango y convierte lo ya escrito (un texto vacío o inválido se deja como está).
export function setRangeUnit(item: IngredientDraft, unit: RangeUnit | null): IngredientDraft {
  const from = item.rangeUnit?.grams ?? 1
  const to = unit?.grams ?? 1
  const decimals = unit === null ? RANGE_GRAMS_DECIMALS : RANGE_UNIT_DECIMALS
  const convert = (text: string): string => {
    const value = parseDecimal(text)
    return value === null ? text : shareText(roundTo((value * from) / to, decimals))
  }
  return { ...item, minG: convert(item.minG), maxG: convert(item.maxG), rangeUnit: unit }
}

// Una principal sin unidad de rango y con alimento de ración por unidades pasa a escribirse en esa unidad,
// pero solo si los gramos escritos caben exactos en ella: si no, se queda en gramos para no alterar lo guardado.
export function withFoodRangeUnit(item: IngredientDraft, food: Food | undefined): IngredientDraft {
  if (!isMainRole(item.role) || item.rangeUnit !== null) return item
  const unit = portionRangeUnit(food)
  return unit && fitsInUnit(item, unit) ? setRangeUnit(item, unit) : item
}

export function dishToDraft(dish: Dish, foods: readonly Food[] = []): DishDraft {
  return {
    id: dish.id,
    name: dish.name,
    batchFriendly: dish.batchFriendly,
    fixedProportion: dish.proportion != null,
    referenceG: dish.proportion ? shareText(dish.proportion.referenceG) : '',
    totalMinG: dish.proportion?.minTotalG != null ? shareText(dish.proportion.minTotalG) : '',
    totalMaxG: dish.proportion?.maxTotalG != null ? shareText(dish.proportion.maxTotalG) : '',
    fridgeDays: String(dish.fridgeDays),
    steps: dish.steps,
    ingredients: dish.ingredients.map((item) => withFoodRangeUnit({
      key: item.id,
      foodId: item.foodId,
      role: item.role,
      amount: item.amount === null ? '' : String(item.amount).replace('.', ','),
      unitId: item.unitId ?? '',
      basis: item.basis ?? 'serving',
      countsKcal: item.countsKcal,
      share: shareText(item.share),
      minG: item.minAmount === null ? '' : shareText(item.minAmount),
      maxG: item.maxAmount === null ? '' : shareText(item.maxAmount),
      rangeUnit: null,
      prep: item.prep ?? '',
    }, foods.find((food) => food.id === item.foodId))),
  }
}

// share: el % ya validado de una principal que comparte macro con otras; en el resto, 100.
// range: el rango ya validado de una principal (en el resto, sin rango).
function ingredientPayload(item: IngredientDraft, share: number, range: PortionRange): Result<Json> {
  if (item.prep.trim().length > PREP_MAX_LENGTH) return failure(`El corte admite hasta ${PREP_MAX_LENGTH} caracteres.`, 'ingredients')
  const isMain = isMainRole(item.role)
  const base = {
    food_id: item.foodId,
    role: item.role,
    counts_kcal: isMain ? false : item.countsKcal,
    share_pct: share,
    min_amount: isMain ? range.min : null,
    max_amount: isMain ? range.max : null,
    prep: item.prep.trim() === '' ? null : item.prep.trim(),
  }
  if (isMain) return { data: { ...base, amount: null, unit_id: null, basis: null }, error: null }

  const amount = parseDecimal(item.amount)
  if (item.role === 'peripheral') {
    if (amount === null || amount <= 0) return failure('Pon la cantidad de cada periférico.', 'ingredients')
    return { data: { ...base, amount, unit_id: item.unitId || null, basis: item.basis }, error: null }
  }

  if (item.amount.trim() !== '' && (amount === null || amount <= 0)) {
    return failure('Revisa la cantidad de los básicos.', 'ingredients')
  }
  return { data: { ...base, amount, unit_id: amount === null ? null : item.unitId || null, basis: null }, error: null }
}

type PortionRange = { min: number | null; max: number | null }

// Vacío = sin límite por ese lado; si hay valor, de 0 (excluido) a PORTION_RANGE_MAX_G (en gramos),
// y el máximo no baja del mínimo. Se escribe en la unidad del rango y se guarda en gramos.
function parsePortionRange(item: IngredientDraft): Result<PortionRange> {
  const factor = item.rangeUnit?.grams ?? 1
  const parse = (text: string) => {
    if (text.trim() === '') return null
    const value = parseDecimal(text)
    return value === null ? null : roundTo(value * factor, RANGE_GRAMS_DECIMALS)
  }
  const min = parse(item.minG)
  const max = parse(item.maxG)
  const invalid = (value: number | null, text: string) =>
    text.trim() !== '' && (value === null || value <= 0 || value > PORTION_RANGE_MAX_G)
  if (invalid(min, item.minG) || invalid(max, item.maxG)) {
    const limit = item.rangeUnit
      ? pluralizeUnit(Math.floor((PORTION_RANGE_MAX_G / factor) * 10) / 10, item.rangeUnit.name)
      : `${PORTION_RANGE_MAX_G} g`
    return failure(`El rango por ración va de más de 0 a ${limit}.`, 'ingredients')
  }
  if (min !== null && max !== null && max < min) {
    return failure('El máximo por ración no puede ser menor que el mínimo.', 'ingredients')
  }
  return { data: { min, max }, error: null }
}

const PROPORTION_NOT_FIXED = { fixed_proportion: false } as const

// Un plato de proporción fija lleva una sola principal, los gramos de esa principal en la receta y, si se ponen,
// una ración total con el máximo por encima del mínimo. Sin la marca se guarda fixed_proportion: false (borra lo anterior).
function validateProportion(draft: DishDraft): Result<Record<string, Json>> {
  if (!draft.fixedProportion) return { data: PROPORTION_NOT_FIXED, error: null }
  if (draft.ingredients.filter((item) => isMainRole(item.role)).length !== 1) {
    return failure('Un plato de proporción fija lleva una sola principal.', 'proportion')
  }
  const reference = parseDecimal(draft.referenceG ?? '')
  if (reference === null || reference <= 0 || reference > PORTION_RANGE_MAX_G) {
    return failure('Pon los gramos de la principal en la receta.', 'proportion')
  }
  const total = (text: string | undefined): number | null | 'bad' => {
    if (!text || text.trim() === '') return null
    const value = parseDecimal(text)
    return value === null || value <= 0 || value > PORTION_RANGE_TOTAL_MAX_G ? 'bad' : roundTo(value, RANGE_GRAMS_DECIMALS)
  }
  const min = total(draft.totalMinG)
  const max = total(draft.totalMaxG)
  if (min === 'bad' || max === 'bad') return failure('La ración total va de más de 0 a 2000 g.', 'proportion')
  if (min !== null && max !== null && max < min) {
    return failure('El máximo de la ración total no puede ser menor que el mínimo.', 'proportion')
  }
  return {
    data: { fixed_proportion: true, reference_g: reference, total_min_g: min, total_max_g: max },
    error: null,
  }
}

export function validateDishDraft(draft: DishDraft): Result<SaveDishInput> {
  const name = draft.name.trim()
  if (name.length === 0) return failure('Escribe el nombre del plato.', 'name')
  if (name.length > DISH_NAME_MAX) return failure(`El nombre admite hasta ${DISH_NAME_MAX} caracteres.`, 'name')

  const days = Number(draft.fridgeDays)
  if (!Number.isInteger(days) || days < FRIDGE_DAYS_MIN || days > FRIDGE_DAYS_MAX) {
    return failure('Los días en nevera van de 1 a 14.', 'fridgeDays')
  }

  // Los pasos en blanco se descartan; el resto se guarda recortado.
  const steps = draft.steps.map((step) => step.trim()).filter((step) => step !== '')
  if (steps.length > DISH_STEPS_MAX) return failure(`Los pasos admiten hasta ${DISH_STEPS_MAX}.`, 'steps')
  if (steps.some((step) => step.length > DISH_STEP_MAX_LENGTH)) {
    return failure(`Cada paso admite hasta ${DISH_STEP_MAX_LENGTH} caracteres.`, 'steps')
  }

  if (draft.ingredients.length === 0) return failure('Añade al menos un ingrediente.', 'ingredients')
  if (draft.ingredients.some((i) => i.foodId === '')) return failure('Elige el alimento de cada ingrediente.', 'ingredients')
  if (new Set(draft.ingredients.map((i) => i.foodId)).size !== draft.ingredients.length) {
    return failure('Ese alimento está dos veces en el plato.', 'ingredients')
  }

  // Varias principales del mismo tipo: cada % de 1 a 100 y la suma, 100. Con una sola se guarda 100 sin preguntar.
  const shares = new Map<string, number>()
  for (const role of MAIN_ROLES) {
    const group = draft.ingredients.filter((i) => i.role === role)
    if (group.length < 2) continue
    const values = group.map((i) => parseDecimal(i.share))
    if (values.some((value) => value === null || value < SHARE_MIN || value > SHARE_TOTAL)) {
      return failure(`Cada porcentaje va de ${SHARE_MIN} a ${SHARE_TOTAL}.`, 'ingredients')
    }
    const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    if (Math.abs(total - SHARE_TOTAL) > SHARE_TOLERANCE) {
      return failure(
        `Los porcentajes ${SHARE_OF[role]} principal suman ${formatNumber(total)} %: tienen que sumar ${SHARE_TOTAL}.`,
        'ingredients',
      )
    }
    group.forEach((item, index) => shares.set(item.key, values[index] ?? SHARE_TOTAL))
  }

  const proportion = validateProportion(draft)
  if (proportion.error) return proportion

  const ingredients: Json[] = []
  for (const item of draft.ingredients) {
    const range = isMainRole(item.role) ? parsePortionRange(item) : { data: { min: null, max: null }, error: null }
    if (range.error) return range
    const payload = ingredientPayload(item, shares.get(item.key) ?? SHARE_TOTAL, range.data)
    if (payload.error) return payload
    ingredients.push(payload.data)
  }

  return {
    data: {
      dish: {
        ...(draft.id ? { id: draft.id } : {}),
        name,
        batch_friendly: draft.batchFriendly,
        ...proportion.data,
        fridge_days: days,
        steps,
      },
      ingredients,
    },
    error: null,
  }
}

export async function saveDish(householdId: string, input: SaveDishInput): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('save_dish', {
    hid: householdId,
    dish: input.dish,
    ingredients: input.ingredients,
  })
  if (error) return failure(catalogErrorMessage(error))
  // Cambiar ingredientes o si es básico de despensa cambia lo que lleva cada comida (meal_needs).
  markPlanChanged()
  return { data, error: null }
}

export async function deleteDish(dishId: string): Promise<Result<null>> {
  const { data, error } = await supabase.from('dishes').delete().eq('id', dishId).select('id')
  if (error) return failure(catalogErrorMessage(error, DELETE_FAILED))
  if (data.length === 0) return failure(GONE_MESSAGE)
  markPlanChanged()
  return { data: null, error: null }
}

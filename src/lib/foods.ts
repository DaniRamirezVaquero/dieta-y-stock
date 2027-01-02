import type { FoodCategory, FoodKeeping, FoodStockMode, StorageLocation, StoreKind } from '@/lib/catalogLabels'
import { UNIT_GRAMS_MAX } from '@/lib/amountLimits'
import { DELETE_FAILED, LOAD_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { type MainKind } from '@/lib/mainKinds'
import { PRODUCT_COLUMNS, toMercadonaProduct, type MercadonaProduct, type ProductRowInput } from '@/lib/mercadonaFormat'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import { checkEnvase } from '@/lib/foodEnvase'
import { checkUnitsPreset } from '@/lib/foodUnitsPreset'
import { productChange } from '@/lib/productDraft'
import { failure, type FailureDetail, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/types/database'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { proposeHomeDays, proposeOpenDays, proposeOpenedLocation, proposeStaple, proposeStockMode } from '@/lib/stockDefaults'
import { unitProblem } from '@/lib/unitProblems'

export type FoodUnit = { id: string; name: string; grams: number }

// Campos del formulario a los que puede apuntar un error de validación.
export type FoodField = 'name' | 'kcal' | 'protein' | 'carbs' | 'fat' | 'maxServingG' | 'portionStepG' | 'portionUnit' | 'purchaseStepG' | 'purchaseUnit' | 'restockAt' | 'restockQty' | 'units' | 'openDays' | 'openUnit' | 'thawYield' | 'packName' | 'packGrams' | 'unitName' | 'unitGrams'

export type Food = {
  id: string
  name: string
  category: FoodCategory
  kcal: number
  protein: number
  carbs: number
  fat: number
  store: StoreKind
  location: StorageLocation
  isStaple: boolean
  // Cómo se conserva: 'weekly' se compra en su semana; 'keeps' y 'weekly' nunca van al congelador.
  keeping: FoodKeeping
  // Cómo se gasta: 'weighed' sale del stock al confirmar; «a ojo», no ('by_pack' por envase, 'presence' hay o no hay).
  stockMode: FoodStockMode
  // Días que dura abierto; null = no caduca al abrirse (no avisa ni notifica).
  openDays: number | null
  // #294: ¿es un envase que se abre? null o ausente = lo dice el formato de compra (`isLooseFood`).
  opens?: boolean | null
  // #473: dentro de un plato cuenta sin el alcohol. En el borrador, sin valor = lo propone el nombre.
  hasAlcohol?: boolean
  // false = se usa congelado (el pan que se tuesta): no avisa ni notifica de descongelarlo.
  thawNeeded: boolean
  // Fracción útil al descongelar (0,72: de 500 g congelados salen 360 g); null = pesa igual. Fase 54.
  thawYield?: number | null
  // A dónde va un envase al abrirse; null = se queda donde está.
  openedLocation: StorageLocation | null
  // Producto de la casa (papel higiénico…): no es comida, siempre «hay / no hay», y dietas y platos no lo ven.
  household: boolean
  // Unidad de un producto de casa (`HOUSEHOLD_UNITS`: ud, pack, botella…); null en la comida. Fase 55b.
  householdUnit?: string | null
  maxServingG: number | null
  // Tipo de principal (proteína o hidrato) que fija el tope o el mínimo de su ración; null = sin tipo.
  mainKind: MainKind | null
  // Paso práctico de ración en gramos (null = el de su categoría) o unidad entera de ración (excluyentes).
  portionStepG: number | null
  portionUnitId: string | null
  // Formato de compra: múltiplo en gramos (null = el habitual de su tienda) o unidad casera (excluyentes).
  purchaseStepG: number | null
  purchaseUnitId: string | null
  // Bug 49 B: unidad suelta dentro del envase (la lata de un pack): gastar una entera no deja el pack «abierto». Opcional: sin ella, el envase entero es lo que se abre.
  openUnitId?: string | null
  // #248: con `restockAt` envases o menos en casa, la compra pide `restockQty` (solo «por envases»). null = sin mínimo.
  restockAt?: number | null
  restockQty?: number | null
  units: FoodUnit[]
  // Producto de Mercadona vinculado (formato de compra, foto y macros por EAN), o null.
  mercadonaProduct: MercadonaProduct | null
  // Fase 34 C: otros productos que también sirven (el vinculado de arriba es el preferido). Opcional: lo pueblan las
  // lecturas de `foods`; sin él (datos de prueba, alimentos nuevos) son ninguno.
  extraProducts?: MercadonaProduct[]
  // Mejora 87: los alimentos con el mismo grupo son la misma base en otra forma (lo confirma una persona).
  equivalenceGroup?: string | null
}

// Borrador del formulario: los números como texto tal cual se escriben.
export type FoodDraft = {
  id?: string
  name: string
  category: FoodCategory
  kcal: string
  protein: string
  carbs: string
  fat: string
  store: StoreKind
  location: StorageLocation
  isStaple: boolean
  keeping: FoodKeeping
  stockMode: FoodStockMode
  // Días que dura abierto ('' = no caduca al abrirse).
  openDays: string
  // La marca «Es un envase que se abre» si ya estaba puesta o la persona la ha tocado.
  opens?: boolean | null
  hasAlcohol?: boolean
  // false = se usa sin descongelar (no avisa de sacarlo del congelador).
  thawNeeded: boolean
  // % que queda útil al descongelar ('' = pesa igual): «72» = de 500 g congelados salen 360 g.
  thawYieldPct?: string
  // A dónde va al abrirse ('' = se queda donde está).
  openedLocation: StorageLocation | ''
  // La persona ya eligió «Cómo se gasta» / «Abierto dura» / «Abierto, va a»: un alimento nuevo deja de proponerlos solo.
  stockModeTouched?: boolean
  // «Se pesa» o su preset «Por unidades», solo de la ficha: por debajo los dos son `weighed`.
  usageChoice?: 'weighed' | 'units'
  openDaysTouched?: boolean
  // La casilla «¿Caduca una vez abierto?» si la persona la ha tocado; si no, manda que haya días.
  openExpires?: boolean
  openedLocationTouched?: boolean
  isStapleTouched?: boolean
  // Alimento nuevo al que se llega con «Crear a mano»: la ficha se abre sin volver a buscar por nombre.
  skipNameSearch?: boolean
  maxServingG: string
  // Tipo de ración ('' = sin tipo).
  mainKind: MainKind | ''
  portionStepG: string
  // Nombre de la unidad de ración ('' = ninguna): las unidades nuevas aún no tienen id.
  portionUnit: string
  purchaseStepG: string
  // Nombre de la unidad de compra ('' = ninguna), como la de ración.
  purchaseUnit: string
  // Bug 49 B: nombre de la unidad suelta dentro del envase ('' = ninguna).
  openUnit?: string
  // Mínimo en casa, en envases ('' = sin mínimo).
  restockAt?: string
  restockQty?: string
  // Producto entero (no solo el id) para pintarlo sin recargar; solo se guarda al pulsar «Guardar».
  mercadonaProduct: MercadonaProduct | null
  // Fase 34 C: los otros productos que sirven, como estaban al abrir la ficha. Se escriben al momento desde la ficha
  // (`addFoodProduct`/`removeFoodProduct`), no con «Guardar»; aquí solo es el punto de partida.
  extraProducts?: MercadonaProduct[]
  // La sección de Mercadona se tocó (elegir, cambiar o quitar el producto): solo entonces se manda el vínculo al guardar,
  // para no pisar el que un ticket haya puesto mientras la ficha estaba abierta.
  mercadonaTouched?: boolean
  // key: identidad estable de la fila en la pantalla (el id si ya existe).
  // envase/portion: se escribe desde los campos de «Por envases» / «Por unidades» (ver `foodEnvase` y `foodUnitsPreset`).
  units: Array<{ key: string; id?: string; name: string; grams: string; envase?: boolean; portion?: boolean }>
}

export type SaveFoodInput = {
  food: Json
  units: Json
}

const FOOD_NAME_MAX = 80
const KCAL_MAX = 900
const MACRO_TOTAL_MAX = 100
const MAX_SERVING_LIMIT_G = 2000
const PORTION_STEP_LIMIT_G = 500
const PURCHASE_STEP_LIMIT_G = 5000
export { UNIT_GRAMS_MAX }
const GONE_MESSAGE = 'Ya no existe. Vuelve a la lista y recarga.'

const FOOD_COLUMNS =
  `id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location, is_pantry_staple, keeping, stock_mode, open_days, opens, has_alcohol, thaw_needed, thaw_yield, opened_location, is_household, household_unit, max_serving_g, main_kind, portion_step_g, portion_unit_id, purchase_step_g, purchase_unit_id, open_unit_id, restock_at, restock_qty, equivalence_group, mercadona_product_id, mercadona_products!foods_mercadona_product_id_fkey(${PRODUCT_COLUMNS}), food_products(mercadona_products(${PRODUCT_COLUMNS})), food_units!food_units_food_fkey(id, name, grams)`

type FoodRow = {
  id: string
  name: string
  category: FoodCategory
  kcal_100g: number
  protein_100g: number
  carbs_100g: number
  fat_100g: number
  default_store: StoreKind
  default_location: StorageLocation
  is_pantry_staple: boolean
  keeping: FoodKeeping
  stock_mode: FoodStockMode
  open_days: number | null
  opens?: boolean | null
  has_alcohol?: boolean
  thaw_needed: boolean
  thaw_yield?: number | null
  opened_location: StorageLocation | null
  is_household: boolean
  household_unit?: string | null
  max_serving_g: number | null
  main_kind: MainKind | null
  portion_step_g: number | null
  portion_unit_id: string | null
  purchase_step_g: number | null
  purchase_unit_id: string | null
  open_unit_id?: string | null
  restock_at?: number | null
  restock_qty?: number | null
  equivalence_group?: string | null
  food_units: FoodUnit[]
  mercadona_products: ProductRowInput | null
  // Fase 34 C: otros productos que también sirven (embebidos desde `food_products`).
  food_products?: { mercadona_products: ProductRowInput | null }[]
}

function toFood(row: FoodRow): Food {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    kcal: row.kcal_100g,
    protein: row.protein_100g,
    carbs: row.carbs_100g,
    fat: row.fat_100g,
    store: row.default_store,
    location: row.default_location,
    isStaple: row.is_pantry_staple,
    keeping: row.keeping,
    stockMode: row.stock_mode,
    openDays: row.open_days,
    opens: row.opens ?? null,
    ...(typeof row.has_alcohol === 'boolean' ? { hasAlcohol: row.has_alcohol } : {}),
    thawNeeded: row.thaw_needed,
    thawYield: row.thaw_yield ?? null,
    openedLocation: row.opened_location,
    household: row.is_household,
    householdUnit: row.household_unit ?? null,
    maxServingG: row.max_serving_g,
    mainKind: row.main_kind,
    portionStepG: row.portion_step_g,
    portionUnitId: row.portion_unit_id,
    purchaseStepG: row.purchase_step_g,
    purchaseUnitId: row.purchase_unit_id,
    openUnitId: row.open_unit_id ?? null,
    restockAt: row.restock_at ?? null,
    restockQty: row.restock_qty ?? null,
    equivalenceGroup: row.equivalence_group ?? null,
    units: [...row.food_units].sort((a, b) => a.grams - b.grams),
    mercadonaProduct: row.mercadona_products ? toMercadonaProduct(row.mercadona_products) : null,
    extraProducts: (row.food_products ?? []).flatMap((link) => (link.mercadona_products ? [toMercadonaProduct(link.mercadona_products)] : [])),
  }
}

// Lo «a ojo» cuenta en macros y en la compra, pero no resta del stock al confirmar.
export const isByEye = (food: Pick<Food, 'stockMode'>): boolean => food.stockMode !== 'weighed'

// Sin `withHousehold`, solo la comida (dietas, platos, catálogo); con él, también los productos de la casa, que
// necesitan la lista de la compra y Stock.
export async function fetchFoods(householdId: string, { withHousehold = false } = {}): Promise<Result<Food[]>> {
  // Siempre la misma lectura, para que la caché valga para las dos: los productos de la casa se quitan aquí.
  const { data, error } = await supabase.from('foods').select(FOOD_COLUMNS).eq('household_id', householdId).order('name')

  if (error) return failure(error.message)
  const foods = data.map(toFood)
  return { data: withHousehold ? foods : foods.filter((food) => !food.household), error: null }
}

export async function fetchFood(foodId: string): Promise<Result<Food | null>> {
  const { data, error } = await supabase.from('foods').select(FOOD_COLUMNS).eq('id', foodId).maybeSingle()

  if (error) return failure(error.message)
  return { data: data ? toFood(data) : null, error: null }
}

export function emptyFoodDraft(): FoodDraft {
  return {
    name: '',
    category: 'other',
    kcal: '',
    protein: '',
    carbs: '',
    fat: '',
    store: 'mercadona',
    location: 'pantry',
    isStaple: false,
    keeping: 'freezes',
    stockMode: 'weighed',
    openDays: '',
    thawNeeded: true,
    thawYieldPct: '',
    openedLocation: '',
    maxServingG: '',
    mainKind: '',
    portionStepG: '',
    portionUnit: '',
    purchaseStepG: '',
    purchaseUnit: '',
    openUnit: '',
    restockAt: '',
    restockQty: '',
    mercadonaProduct: null,
    units: [],
  }
}

// Borrador de un alimento nuevo creado desde otro flujo (plato, ticket, stock), con lo que ya se sabe de él.
export function quickFoodDraft(
  prefill: Partial<Pick<FoodDraft, 'name' | 'category' | 'store' | 'location' | 'mercadonaProduct' | 'skipNameSearch'>> = {},
): FoodDraft {
  const draft = { ...emptyFoodDraft(), ...prefill }
  const product = prefill.mercadonaProduct
  return product ? { ...draft, ...productChange(draft, product, { useProductName: true }).change } : draft
}

export function foodToDraft(food: Food): FoodDraft {
  return {
    id: food.id,
    name: food.name,
    category: food.category,
    kcal: formatNumber(food.kcal),
    protein: formatNumber(food.protein),
    carbs: formatNumber(food.carbs),
    fat: formatNumber(food.fat),
    store: food.store,
    location: food.location,
    isStaple: food.isStaple,
    keeping: food.keeping,
    stockMode: food.stockMode,
    openDays: food.openDays === null ? '' : String(food.openDays),
    opens: food.opens ?? null,
    ...(typeof food.hasAlcohol === 'boolean' ? { hasAlcohol: food.hasAlcohol } : {}),
    thawNeeded: food.thawNeeded,
    thawYieldPct: food.thawYield == null ? '' : formatNumber(Math.round(food.thawYield * THAW_YIELD_PERCENT)),
    openedLocation: food.openedLocation ?? '',
    maxServingG: food.maxServingG === null ? '' : formatNumber(food.maxServingG),
    mainKind: food.mainKind ?? '',
    portionStepG: food.portionStepG === null ? '' : formatNumber(food.portionStepG),
    portionUnit: food.units.find((unit) => unit.id === food.portionUnitId)?.name ?? '',
    purchaseStepG: food.purchaseStepG === null ? '' : formatNumber(food.purchaseStepG),
    purchaseUnit: food.units.find((unit) => unit.id === food.purchaseUnitId)?.name ?? '',
    openUnit: food.units.find((unit) => unit.id === food.openUnitId)?.name ?? '',
    restockAt: food.restockAt == null ? '' : formatNumber(food.restockAt),
    restockQty: food.restockQty == null ? '' : formatNumber(food.restockQty),
    mercadonaProduct: food.mercadonaProduct,
    extraProducts: food.extraProducts ?? [],
    units: food.units.map((unit) => ({ key: unit.id, id: unit.id, name: unit.name, grams: formatNumber(unit.grams) })),
  }
}

// Las columnas guardan un decimal: se redondea antes de validar para que lo que se
// comprueba aquí (p. ej. la suma de macros) sea lo mismo que guarda Postgres.
const roundToTenth = (value: number) => Math.round(value * 10) / 10

function numberInRange(text: string, min: number, max: number, message: string, field: FoodField): Result<number> {
  const parsed = parseDecimal(text)
  const value = parsed === null ? null : roundToTenth(parsed)
  if (value === null || value < min || value > max) return failure(message, field)
  return { data: value, error: null }
}

type UnitInput = { id?: string; name: string; grams: number }

function validateUnits(units: FoodDraft['units']): Result<UnitInput[]> {
  const problem = unitProblem(units)
  if (problem) return failure(problem.message, 'units')
  const clean: UnitInput[] = []

  for (const unit of units) {
    const name = unit.name.trim()
    if (name === '') continue
    const grams = roundToTenth(parseDecimal(unit.grams) as number)
    clean.push(unit.id ? { id: unit.id, name, grams } : { name, grams })
  }

  return { data: clean, error: null }
}

const OPEN_DAYS_MAX = 365
const THAW_YIELD_PERCENT = 100
const THAW_YIELD_MIN_PCT = 10

// «Rinde al descongelar»: porcentaje entre 10 y 100 que se guarda como fracción; vacío (o «hay / no hay») = pesa igual.
function validateThawYield(draft: FoodDraft): Result<number | null> {
  const text = (draft.thawYieldPct ?? '').trim()
  if (text === '' || draft.stockMode === 'presence') return { data: null, error: null }
  const pct = parseDecimal(text)
  if (pct === null || pct < THAW_YIELD_MIN_PCT || pct > THAW_YIELD_PERCENT) {
    return failure(`«Rinde al descongelar» va de ${THAW_YIELD_MIN_PCT} a ${THAW_YIELD_PERCENT} %.`, 'thawYield')
  }
  return { data: pct / THAW_YIELD_PERCENT, error: null }
}

// «Abierto dura»: días enteros; vacío = no caduca al abrirse. En «hay / no hay» es «Dura en casa» (#280): vacío = no
// se avisa de revisarlo.
function validateOpenDays(draft: FoodDraft): Result<number | null> {
  const text = draft.openDays.trim()
  const presence = draft.stockMode === 'presence'
  if (!presence && draft.opens === false) return { data: null, error: null }
  if (text === '') {
    if (presence) return { data: null, error: null }
    return draft.openExpires ? failure('Pon cuántos días dura abierto o desmarca la casilla.', 'openDays') : { data: null, error: null }
  }
  const days = Number(text)
  if (!Number.isInteger(days) || days < 1 || days > OPEN_DAYS_MAX) {
    return failure(`Los días que dura ${presence ? 'en casa' : 'abierto'} van de 1 a ${OPEN_DAYS_MAX}.`, 'openDays')
  }
  return { data: days, error: null }
}

// Lo que se propone para un alimento nuevo mientras la persona no haya elegido «Básico», «Cómo se gasta» ni «Abierto dura»:
// devuelve el cambio con la propuesta añadida. Un alimento que ya existe no cambia solo.
export function withStockProposal(draft: FoodDraft, change: Partial<FoodDraft>): Partial<FoodDraft> {
  // Los días significan otra cosa a cada lado de «hay / no hay» (abierto o en casa): al cruzar, no se heredan.
  const crossed = change.stockMode !== undefined && (change.stockMode === 'presence') !== (draft.stockMode === 'presence')
  if (draft.id !== undefined) {
    if (!crossed) return change
    const merged = { ...draft, ...change }
    const days =
      change.stockMode === 'presence'
        ? proposeHomeDays({ name: merged.name, category: merged.category, store: merged.store, location: merged.location })
        : null
    return { ...change, openDays: days === null ? '' : String(days), openExpires: undefined }
  }
  const merged = { ...draft, ...change }
  const input = {
    name: merged.name,
    category: merged.category,
    store: merged.store,
    location: merged.location,
    product: merged.mercadonaProduct,
  }
  const proposal: Partial<FoodDraft> = {}
  if (!merged.isStapleTouched) {
    const staple = proposeStaple(input)
    if (staple !== merged.isStaple) proposal.isStaple = staple
  }
  if (!merged.stockModeTouched) {
    const mode = proposeStockMode(input)
    if (mode !== merged.stockMode) proposal.stockMode = mode
  }
  if (!merged.openDaysTouched) {
    const days = (proposal.stockMode ?? merged.stockMode) === 'presence' ? proposeHomeDays(input) : proposeOpenDays(input)
    const text = days === null ? '' : String(days)
    if (text !== merged.openDays) proposal.openDays = text
  }
  if (!merged.openedLocationTouched) {
    const place = proposeOpenedLocation(input)
    if ((place ?? '') !== merged.openedLocation) proposal.openedLocation = place ?? ''
  }
  return { ...change, ...proposal }
}

type PortionInput = { stepG: number | null; unit: string | null }

// La ración por unidades enteras y el paso en gramos se excluyen: con unidad, el paso se descarta.
function validatePortion(draft: FoodDraft, units: UnitInput[]): Result<PortionInput> {
  const unitText = draft.portionUnit.trim()
  if (unitText !== '') {
    const unit = units.find((candidate) => candidate.name.toLowerCase() === unitText.toLowerCase())
    if (!unit) return failure('Elige una unidad de la lista para la ración.', 'portionUnit')
    return { data: { stepG: null, unit: unit.name }, error: null }
  }
  if (draft.portionStepG.trim() === '') return { data: { stepG: null, unit: null }, error: null }
  const parsed = parseDecimal(draft.portionStepG)
  if (parsed === null || parsed <= 0 || parsed > PORTION_STEP_LIMIT_G) {
    return failure(`El paso de ración va de más de 0 a ${PORTION_STEP_LIMIT_G} g.`, 'portionStepG')
  }
  return { data: { stepG: roundToTenth(parsed), unit: null }, error: null }
}

// Igual que la ración: con unidad de compra, el múltiplo en gramos se descarta.
function validatePurchase(draft: FoodDraft, units: UnitInput[]): Result<PortionInput> {
  const unitText = draft.purchaseUnit.trim()
  if (unitText !== '') {
    const unit = units.find((candidate) => candidate.name.toLowerCase() === unitText.toLowerCase())
    if (!unit) return failure('Elige una unidad de la lista para la compra.', 'purchaseUnit')
    return { data: { stepG: null, unit: unit.name }, error: null }
  }
  if (draft.purchaseStepG.trim() === '') return { data: { stepG: null, unit: null }, error: null }
  const parsed = parseDecimal(draft.purchaseStepG)
  if (parsed === null || parsed <= 0 || parsed > PURCHASE_STEP_LIMIT_G) {
    return failure(`El múltiplo de compra va de más de 0 a ${PURCHASE_STEP_LIMIT_G} g.`, 'purchaseStepG')
  }
  return { data: { stepG: roundToTenth(parsed), unit: null }, error: null }
}

// Unidad suelta dentro del envase: opcional, y solo tiene sentido con unidad de compra (el pack).
function validateOpenUnit(draft: FoodDraft, units: UnitInput[], purchaseUnit: string | null): Result<string | null> {
  const text = (draft.openUnit ?? '').trim()
  if (text === '') return { data: null, error: null }
  const unit = units.find((candidate) => candidate.name.toLowerCase() === text.toLowerCase())
  if (!unit) return failure('Elige una unidad de la lista para la unidad suelta.', 'openUnit')
  if (purchaseUnit === null) return failure('La unidad suelta va dentro de un envase: elige antes la unidad de compra.', 'openUnit')
  if (unit.name === purchaseUnit) return failure('La unidad suelta tiene que ser distinta de la de compra.', 'openUnit')
  return { data: unit.name, error: null }
}

const RESTOCK_MAX = 99

// Mínimo en casa: envases enteros; sin «cuándo» (o sin ir por envases) no hay mínimo y sin «cuántos» se pide uno.
function validateRestock(draft: FoodDraft): Result<{ at: number | ''; qty: number | '' }> {
  const atText = (draft.restockAt ?? '').trim()
  if (draft.stockMode !== 'by_pack' || atText === '') return { data: { at: '', qty: '' }, error: null }
  const at = Number(atText)
  if (!Number.isInteger(at) || at < 0 || at > RESTOCK_MAX) {
    return failure(`Los envases para avisar van de 0 a ${RESTOCK_MAX}.`, 'restockAt')
  }
  const qtyText = (draft.restockQty ?? '').trim()
  const qty = qtyText === '' ? 1 : Number(qtyText)
  if (!Number.isInteger(qty) || qty < 1 || qty > RESTOCK_MAX) {
    return failure(`Los envases a pedir van de 1 a ${RESTOCK_MAX}.`, 'restockQty')
  }
  return { data: { at, qty }, error: null }
}

export function validateFoodDraft(draft: FoodDraft, options: { envaseOptional?: boolean } = {}): Result<SaveFoodInput> {
  const name = draft.name.trim()
  if (name.length === 0) return failure('Escribe el nombre del alimento.', 'name')
  if (name.length > FOOD_NAME_MAX) return failure(`El nombre admite hasta ${FOOD_NAME_MAX} caracteres.`, 'name')

  const blank = ([['kcal', 'Faltan las kcal.'], ['protein', 'Falta la proteína.'], ['carbs', 'Faltan los hidratos.'], ['fat', 'Falta la grasa.']] as const)
    .find(([field]) => draft[field].trim() === '')
  if (blank) return failure(blank[1], blank[0])

  const kcal = numberInRange(draft.kcal, 0, KCAL_MAX, `Revisa las kcal: entre 0 y ${KCAL_MAX}.`, 'kcal')
  if (kcal.error) return kcal
  const protein = numberInRange(draft.protein, 0, MACRO_TOTAL_MAX, 'Revisa la proteína: entre 0 y 100 g.', 'protein')
  if (protein.error) return protein
  const carbs = numberInRange(draft.carbs, 0, MACRO_TOTAL_MAX, 'Revisa los hidratos: entre 0 y 100 g.', 'carbs')
  if (carbs.error) return carbs
  const fat = numberInRange(draft.fat, 0, MACRO_TOTAL_MAX, 'Revisa la grasa: entre 0 y 100 g.', 'fat')
  if (fat.error) return fat
  if (protein.data + carbs.data + fat.data > MACRO_TOTAL_MAX) {
    return failure('Proteína, hidratos y grasa no pueden pasar de 100 g.', 'protein')
  }

  // El máximo por ración solo existe para proteínas (el campo solo se ve con ese tipo).
  let maxServing: number | null = null
  if (draft.category === 'protein' && draft.maxServingG.trim() !== '') {
    const parsed = parseDecimal(draft.maxServingG)
    if (parsed === null || parsed <= 0 || parsed > MAX_SERVING_LIMIT_G) {
      return failure(`Revisa el máximo por ración: entre 0 y ${MAX_SERVING_LIMIT_G} g.`, 'maxServingG')
    }
    maxServing = roundToTenth(parsed)
  }

  const openDays = validateOpenDays(draft)
  if (openDays.error) return openDays

  const thawYield = validateThawYield(draft)
  if (thawYield.error) return thawYield

  const envase = checkEnvase(draft, { optional: options.envaseOptional })
  if (envase.error) return envase
  const preset = checkUnitsPreset(envase.data)
  if (preset.error) return preset
  const checked = preset.data

  const units = validateUnits(checked.units)
  if (units.error) return units

  const portion = validatePortion(checked, units.data)
  if (portion.error) return portion

  const purchase = validatePurchase(checked, units.data)
  if (purchase.error) return purchase
  const openUnit = validateOpenUnit(checked, units.data, purchase.data.unit)
  if (openUnit.error) return openUnit

  const restock = validateRestock(draft)
  if (restock.error) return restock

  return {
    data: {
      food: {
        ...(draft.id ? { id: draft.id } : {}),
        name,
        category: draft.category,
        kcal_100g: kcal.data,
        protein_100g: protein.data,
        carbs_100g: carbs.data,
        fat_100g: fat.data,
        default_store: draft.store,
        default_location: draft.location,
        is_pantry_staple: draft.isStaple,
        keeping: draft.keeping,
        stock_mode: draft.stockMode,
        open_days: openDays.data,
        ...(typeof draft.opens === 'boolean' ? { opens: draft.opens } : {}),
        ...(typeof draft.hasAlcohol === 'boolean' ? { has_alcohol: draft.hasAlcohol } : {}),
        thaw_needed: draft.thawNeeded,
        thaw_yield: thawYield.data ?? '',
        opened_location: draft.openedLocation,
        max_serving_g: maxServing,
        main_kind: draft.mainKind,
        portion_step_g: portion.data.stepG,
        portion_unit: portion.data.unit,
        purchase_step_g: purchase.data.stepG,
        purchase_unit: purchase.data.unit,
        open_unit: openUnit.data,
        restock_at: restock.data.at,
        restock_qty: restock.data.qty,
        ...(draft.mercadonaTouched ? { mercadona_product_id: draft.mercadonaProduct?.id ?? '' } : {}),
      },
      units: units.data.map((unit) => ({ ...unit })),
    },
    error: null,
  }
}

export async function saveFood(householdId: string, input: SaveFoodInput): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('save_food', {
    hid: householdId,
    food: input.food,
    units: input.units,
  })
  if (error) return failure(catalogErrorMessage(error))
  // Cambiar si es básico de despensa cambia lo que lleva cada comida (meal_needs).
  markPlanChanged()
  return { data, error: null }
}

// Cambia solo el comercio (desde la fila de la lista de la compra), sin reenviar la ficha.
export async function setFoodStore(householdId: string, foodId: string, store: StoreKind): Promise<Result<StoreKind>> {
  const { error } = await supabase.rpc('set_food_store', { hid: householdId, fid: foodId, new_store: store })
  if (error) return failure(catalogErrorMessage(error))
  markPlanChanged()
  return { data: store, error: null }
}

const SAVED_NOT_READ = 'Se ha guardado, pero no hemos podido leerlo. Vuelve a intentarlo.'

// `savedId` ya está guardado en el servidor aunque falte `food`: reintentar con él solo relee, no vuelve a crear.
export type CreateFoodResult = { food: Food | null; savedId: string | null; error: FailureDetail | null }

export async function createFood(householdId: string, input: SaveFoodInput, savedId?: string | null): Promise<CreateFoodResult> {
  let id = savedId ?? null
  if (id === null) {
    const saved = await saveFood(householdId, input)
    if (saved.error) return { food: null, savedId: null, error: saved.error }
    id = saved.data
  }
  const read = await fetchFood(id)
  if (read.error || read.data === null) return { food: null, savedId: id, error: { message: SAVED_NOT_READ } }
  return { food: read.data, savedId: id, error: null }
}

// Alimento ya guardado cuya lectura falló, ligado a dónde se creaba (ingrediente, línea…) y a lo que se guardó:
// solo se reutiliza si la clave y el contenido son los mismos; si no, el siguiente guardado crea otro alimento.
export type PendingFood = { key: string; signature: string; id: string }

export const pendingFoodId = (pending: PendingFood | null, key: string, input: SaveFoodInput): string | null =>
  pending !== null && pending.key === key && pending.signature === JSON.stringify(input) ? pending.id : null

export const toPendingFood = (key: string, input: SaveFoodInput, savedId: string | null): PendingFood | null =>
  savedId === null ? null : { key, signature: JSON.stringify(input), id: savedId }

// Al cancelar con un alimento ya guardado, se intenta leerlo para que aparezca en las listas; si falla, no bloquea.
export async function recoverPendingFood(pending: PendingFood | null): Promise<Food | null> {
  if (pending === null) return null
  try {
    const read = await fetchFood(pending.id)
    return read.error ? null : read.data
  } catch {
    return null
  }
}

export async function deleteFood(foodId: string): Promise<Result<null>> {
  const { data, error } = await supabase.from('foods').delete().eq('id', foodId).select('id')
  if (error) return failure(catalogErrorMessage(error, DELETE_FAILED))
  if (data.length === 0) return failure(GONE_MESSAGE)
  markPlanChanged()
  return { data: null, error: null }
}

// Crea los genéricos de grupo («Fruta», «Frutos secos»…) que la casa no tenga; devuelve cuántos.
export async function ensureGenericFoods(householdId: string): Promise<Result<number>> {
  const { data, error } = await supabase.rpc('load_generic_foods', { hid: householdId })
  return error ? failure(catalogErrorMessage(error, LOAD_FAILED)) : { data, error: null }
}

export async function loadStarterCatalog(householdId: string): Promise<Result<number>> {
  const { data, error } = await supabase.rpc('load_starter_catalog', { hid: householdId })
  if (error) return failure(catalogErrorMessage(error, LOAD_FAILED))
  // El catálogo ya está cargado: si fallan los genéricos no se da por fallido (la importación los vuelve a pedir).
  await ensureGenericFoods(householdId)
  return { data, error: null }
}

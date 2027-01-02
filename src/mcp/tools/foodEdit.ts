import { catalogErrorMessage } from '@/lib/catalogErrors'
import type { FoodKeeping, StorageLocation, StoreKind } from '@/lib/catalogLabels'
import { equivalentsOf } from '@/lib/foodEquivalence'
import { isCountableUnitName, usesUnitsPreset } from '@/lib/foodUnitsPreset'
import { fetchFoods, foodToDraft, validateFoodDraft, withStockProposal, type Food, type FoodDraft } from '@/lib/foods'
import { MAIN_KIND_FROM_JSON, type MainKindJson } from '@/lib/mainKinds'
import { productGrams, type MercadonaProduct } from '@/lib/mercadonaFormat'
import { ownNameKey } from '@/lib/ownName'
import { parseDecimal } from '@/lib/nutrition'
import { formatBlocker, purchaseFormatChange } from '@/lib/productDraft'
import { supabase } from '@/lib/supabase'
import { dataOf, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import {
  done,
  fail,
  foodInputConflict,
  loadProduct,
  type CreateFoodInput,
  type LoadProduct,
  type Outcome,
  type UnitInput,
} from './catalogWrite'
import { resyncPlan, RESYNC_NOTE, type Resync } from './planResync'
import { pick } from './shoppingWrite'

// Issue 474: consultar, editar y borrar un alimento. La edición parte de la ficha real (`foodToDraft`), aplica solo lo
// recibido y pasa por `validateFoodDraft`, como la app; el borrado solo vale para el estado que se enseñó (`clave`).

// ── Nombres de campo y valores: los mismos que en `crear_alimento` ──────────────────────────────────────────────────

export const CATEGORY_FROM = { proteina: 'protein', hidrato: 'carb', otro: 'other' } as const
export const STORE_FROM = { fruteria: 'greengrocer', carniceria: 'butcher', mercadona: 'mercadona', otra: 'other' } as const
export const PLACE_FROM = { despensa: 'pantry', nevera: 'fridge', congelador: 'freezer' } as const
export const KEEPING_FROM = { se_congela: 'freezes', se_conserva: 'keeps', semanal: 'weekly' } as const
export const USAGE_NAMES = ['se_pesa', 'por_unidades', 'por_envases', 'hay_o_no_hay'] as const

function nameOf<V extends string>(map: Record<string, V>, value: V): string {
  return Object.keys(map).find((key) => map[key] === value) ?? value
}

const THAW_PERCENT = 100

export function foodOut(food: Food, catalog: readonly Food[]) {
  const draft = foodToDraft(food)
  const unitOf = (id: string | null | undefined) => {
    const unit = food.units.find((candidate) => candidate.id === id)
    return unit ? { nombre: unit.name, gramos: unit.grams } : null
  }
  const usage =
    food.stockMode === 'by_pack'
      ? 'por_envases'
      : food.stockMode === 'presence'
        ? 'hay_o_no_hay'
        : usesUnitsPreset(draft)
          ? 'por_unidades'
          : 'se_pesa'
  return {
    nombre: food.name,
    categoria: nameOf(CATEGORY_FROM, food.category),
    kcal: food.kcal,
    proteina_g: food.protein,
    hidratos_g: food.carbs,
    grasa_g: food.fat,
    tienda: nameOf<StoreKind>(STORE_FROM, food.store),
    sitio: nameOf<StorageLocation>(PLACE_FROM, food.location),
    basico_despensa: food.isStaple,
    conservacion: nameOf<FoodKeeping>(KEEPING_FROM, food.keeping),
    como_se_gasta: usage,
    es_envase_que_se_abre: food.opens ?? null,
    lleva_alcohol: food.hasAlcohol ?? false,
    unidad_racion: unitOf(food.portionUnitId),
    paso_racion_g: food.portionStepG,
    unidad_compra: unitOf(food.purchaseUnitId),
    paso_compra_g: food.purchaseStepG,
    unidad_interior: unitOf(food.openUnitId),
    dias_abierto: food.openDays,
    necesita_descongelar: food.thawNeeded,
    rendimiento_descongelar_pct: food.thawYield == null ? null : Math.round(food.thawYield * THAW_PERCENT),
    sitio_al_abrir: food.openedLocation ? nameOf<StorageLocation>(PLACE_FROM, food.openedLocation) : null,
    reposicion: food.restockAt == null ? null : { cuando_queden: food.restockAt, pedir: food.restockQty ?? 1 },
    maximo_racion_g: food.maxServingG,
    tipo_principal: food.mainKind ? nameOf(MAIN_KIND_FROM_JSON, food.mainKind) : null,
    unidades_caseras: food.units.map((unit) => ({ nombre: unit.name, gramos: unit.grams })),
    mercadona_producto: food.mercadonaProduct ? productRef(food.mercadonaProduct) : null,
    tambien_sirven: (food.extraProducts ?? []).map(productRef).sort((a, b) => a.id.localeCompare(b.id)),
    equivalentes: equivalentsOf(food, catalog).map((other) => other.name).sort(),
  }
}

const productRef = (product: MercadonaProduct) => ({ id: product.id, nombre: product.name })

// ── Estado: qué se pierde al borrar, qué lo bloquea y la clave ──────────────────────────────────────────────────────

export type FoodState = {
  name: string
  version: string
  key: string
  lose: {
    stock_packs: number
    stock_grams: number
    stock_history: boolean
    shopping_extras: number
    meal_additions: number
    receipt_aliases: number
    own_exclusion: boolean
    own_shake: boolean
    other_settings: boolean
  }
  blockers: {
    dishes: string[]
    diets: string[]
    own_options: string[]
    breakfast: string[]
    own_extras: string[]
    other_extras: boolean
    own_substitute_for: string[]
    other_substitute: boolean
  }
}

export type LoadFoodState = (owner: Owner, foodId: string) => Promise<FoodState>

const loadFoodState: LoadFoodState = async (owner, foodId) => {
  const { data, error } = await supabase.rpc(
    'mcp_food_state' as never,
    { person: owner.userId, hid: owner.householdId, fid: foodId } as never,
    { get: true },
  )
  if (error) throw new Error(error.message)
  return data as unknown as FoodState
}

export function deletionOut(state: FoodState) {
  const { lose, blockers } = state
  const lost = [
    lose.stock_packs > 0 ? `${lose.stock_packs} envases (${lose.stock_grams} g) del stock, con su historial` : null,
    lose.stock_packs === 0 && lose.stock_history ? 'Su historial de stock' : null,
    lose.shopping_extras > 0 ? `${lose.shopping_extras} apuntes de la lista de la compra` : null,
    lose.meal_additions > 0 ? `${lose.meal_additions} veces añadido a comidas del plan` : null,
    lose.receipt_aliases > 0 ? `${lose.receipt_aliases} equivalencias de tickets` : null,
    lose.own_exclusion ? 'Tu «no lo como»' : null,
    lose.own_shake ? 'Tu batido se queda sin alimento' : null,
    lose.other_settings ? 'Alguien de la casa lo tiene en sus ajustes personales, que lo pierden' : null,
  ].filter((line) => line !== null)
  const blocking = [
    blockers.dishes.length > 0 ? `Platos: ${blockers.dishes.join(', ')}` : null,
    blockers.diets.length > 0 ? `Dietas: ${blockers.diets.join(', ')}` : null,
    blockers.own_options.length > 0 ? `Opciones propias: ${blockers.own_options.join(', ')}` : null,
    blockers.breakfast.length > 0 ? `Es el café o la leche del desayuno en: ${blockers.breakfast.join(', ')}` : null,
    blockers.own_extras.length > 0 ? `Tus comidas puntuales del ${blockers.own_extras.join(', ')}` : null,
    blockers.other_extras ? 'Comidas puntuales de alguien de la casa' : null,
    blockers.own_substitute_for.length > 0 ? `Lo tomas en lugar de: ${blockers.own_substitute_for.join(', ')}` : null,
    blockers.other_substitute ? 'Alguien de la casa lo toma en lugar de otra cosa' : null,
  ].filter((line) => line !== null)
  return { se_pierde: lost, bloqueado_por: blocking, clave: state.key }
}

// ── Consultar ───────────────────────────────────────────────────────────────────────────────────────────────────────

// Con los productos de casa: no se editan aquí (#475), pero su nombre también cuenta como repetido.
export type LoadFoods = (householdId: string) => Promise<Food[]>

const loadFoods: LoadFoods = async (householdId) => dataOf(await fetchFoods(householdId, { withHousehold: true }))

export type FoodDeps = {
  load?: LoadFoods
  loadState?: LoadFoodState
  loadProduct?: LoadProduct
  resync?: Resync
}

async function findFood(owner: Owner, name: string, load: LoadFoods) {
  const foods = await load(owner.householdId)
  const catalog = foods.filter((food) => !food.household)
  return { catalog, food: pick(catalog, name, 'en el catálogo') }
}

export async function readFoodTool(owner: Owner, input: { alimento: string }, deps: FoodDeps = {}) {
  const { catalog, food } = await findFood(owner, input.alimento, deps.load ?? loadFoods)
  if (typeof food === 'string') return { motivo: food }
  const state = await (deps.loadState ?? loadFoodState)(owner, food.id)
  return { alimento: foodOut(food, catalog), si_se_borra: deletionOut(state) }
}

// ── Editar ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export const REMOVABLE = [
  'unidad_racion', 'paso_racion_g', 'unidad_compra', 'paso_compra_g', 'unidad_interior', 'dias_abierto',
  'rendimiento_descongelar_pct', 'sitio_al_abrir', 'reposicion', 'maximo_racion_g', 'tipo_principal',
  'mercadona_producto_id',
] as const

export type UnitChange =
  | { accion: 'anadir'; nombre: string; gramos: number }
  | { accion: 'cambiar'; nombre: string; gramos?: number; nombre_nuevo?: string }
  | { accion: 'quitar'; nombre: string }

export type EditFoodInput = {
  alimento: string
  nombre_nuevo?: string
  categoria?: keyof typeof CATEGORY_FROM
  kcal?: number
  proteina_g?: number
  hidratos_g?: number
  grasa_g?: number
  tienda?: keyof typeof STORE_FROM
  sitio?: keyof typeof PLACE_FROM
  basico_despensa?: boolean
  conservacion?: keyof typeof KEEPING_FROM
  como_se_gasta?: (typeof USAGE_NAMES)[number]
  es_envase_que_se_abre?: boolean
  lleva_alcohol?: boolean
  unidad_racion?: UnitInput
  paso_racion_g?: number
  unidad_compra?: UnitInput
  paso_compra_g?: number
  unidad_interior?: UnitInput
  dias_abierto?: number
  necesita_descongelar?: boolean
  rendimiento_descongelar_pct?: number
  sitio_al_abrir?: keyof typeof PLACE_FROM
  reposicion?: { cuando_queden: number; pedir: number }
  maximo_racion_g?: number
  tipo_principal?: MainKindJson
  unidades?: UnitChange[]
  quitar?: Array<(typeof REMOVABLE)[number]>
  mercadona_producto_id?: string
  usar_formato_mercadona?: boolean
  vincular_aunque_ya_vinculado?: boolean
  tambien_sirven_anadir?: string[]
  tambien_sirven_quitar?: string[]
  equivalente_unir?: string
  equivalente_salir?: boolean
}

const USAGE: Record<(typeof USAGE_NAMES)[number], CreateFoodInput['como_se_gasta']> = {
  se_pesa: 'weighed',
  por_unidades: 'units',
  por_envases: 'by_pack',
  hay_o_no_hay: 'presence',
}

type Units = FoodDraft['units']
const findUnit = (units: Units, name: string) => units.find((unit) => ownNameKey(unit.name) === ownNameKey(name))

// Las referencias a una unidad van por nombre en el borrador: al renombrarla o quitarla, se llevan detrás.
function renameRefs(draft: FoodDraft, from: string, to: string): FoodDraft {
  const next = (name: string) => (name !== '' && ownNameKey(name) === ownNameKey(from) ? to : name)
  return {
    ...draft,
    portionUnit: next(draft.portionUnit),
    purchaseUnit: next(draft.purchaseUnit),
    openUnit: next(draft.openUnit ?? ''),
  }
}

// La unidad de ración, compra o interior que se nombra con sus gramos: la crea si no está. Una que ya existe no cambia
// de peso por aquí (la pueden usar platos y dietas): eso se pide con «unidades: cambiar».
function upsertUnit(draft: FoodDraft, unit: UnitInput): { draft: FoodDraft; name: string } | string {
  const existing = findUnit(draft.units, unit.nombre)
  if (existing) {
    if (parseDecimal(existing.grams) !== unit.gramos) {
      return `La unidad «${existing.name}» pesa ${existing.grams} g y pones ${unit.gramos} g: si cambia su peso, dilo con «unidades» (accion «cambiar»).`
    }
    return { draft, name: existing.name }
  }
  const name = unit.nombre.trim()
  return { draft: { ...draft, units: [...draft.units, { key: `u-${ownNameKey(name)}`, name, grams: String(unit.gramos) }] }, name }
}

function applyUnitChanges(draft: FoodDraft, changes: UnitChange[]): FoodDraft | string {
  let next = draft
  for (const change of changes) {
    const existing = findUnit(next.units, change.nombre)
    if (change.accion === 'anadir') {
      if (existing) return `Ya hay una unidad «${existing.name}»: usa «cambiar».`
      const added = upsertUnit(next, { nombre: change.nombre, gramos: change.gramos })
      if (typeof added === 'string') return added
      next = added.draft
      continue
    }
    if (!existing) {
      const known = next.units.map((unit) => unit.name).join(', ')
      return `No hay ninguna unidad «${change.nombre}»${known ? ` (tiene: ${known})` : ''}.`
    }
    if (change.accion === 'quitar') {
      next = renameRefs({ ...next, units: next.units.filter((unit) => unit !== existing) }, existing.name, '')
      continue
    }
    const name = change.nombre_nuevo?.trim() || existing.name
    const grams = change.gramos === undefined ? existing.grams : String(change.gramos)
    next = { ...next, units: next.units.map((unit) => (unit === existing ? { ...unit, name, grams } : unit)) }
    next = renameRefs(next, existing.name, name)
  }
  return next
}

function clashes(input: EditFoodInput): string | null {
  const both = (input.quitar ?? []).filter((field) => input[field] !== undefined)
  if (both.length > 0) return `${both.join(', ')}: va con valor y en «quitar» a la vez. Elige una cosa.`
  if (input.usar_formato_mercadona && (input.quitar ?? []).includes('mercadona_producto_id')) {
    return 'No se puede quitar el producto y usar su formato a la vez.'
  }
  if (input.usar_formato_mercadona) {
    const own = input.paso_compra_g !== undefined || (input.quitar ?? []).some((field) => field === 'unidad_compra' || field === 'paso_compra_g')
    if (own) return 'usar_formato_mercadona pone el formato de compra: no va con paso_compra_g ni quitando el formato.'
  }
  if (input.equivalente_unir && input.equivalente_salir) return 'Unir y salir de equivalentes a la vez no: elige una cosa.'
  return null
}

// El borrador de la ficha con solo lo recibido aplicado. Devuelve un texto si algo no encaja.
function applyChanges(food: Food, input: EditFoodInput): FoodDraft | string {
  let draft = foodToDraft(food)
  const quitar = new Set(input.quitar ?? [])
  const changed = applyUnitChanges(draft, input.unidades ?? [])
  if (typeof changed === 'string') return changed
  draft = changed

  if (input.nombre_nuevo !== undefined) draft.name = input.nombre_nuevo
  if (input.categoria) draft.category = CATEGORY_FROM[input.categoria]
  if (input.kcal !== undefined) draft.kcal = String(input.kcal)
  if (input.proteina_g !== undefined) draft.protein = String(input.proteina_g)
  if (input.hidratos_g !== undefined) draft.carbs = String(input.hidratos_g)
  if (input.grasa_g !== undefined) draft.fat = String(input.grasa_g)
  if (input.tienda) draft.store = STORE_FROM[input.tienda]
  if (input.sitio) draft.location = PLACE_FROM[input.sitio]
  if (input.basico_despensa !== undefined) draft.isStaple = input.basico_despensa
  if (input.conservacion) draft.keeping = KEEPING_FROM[input.conservacion]
  if (input.como_se_gasta) {
    const usage = USAGE[input.como_se_gasta]
    // Como en la ficha: al cruzar «hay o no hay», los días dejan de valer y se proponen los del otro lado.
    const change = withStockProposal(draft, { stockMode: usage === 'units' ? 'weighed' : usage })
    draft = { ...draft, ...change, usageChoice: usage === 'units' ? 'units' : 'weighed' }
  }
  if (input.lleva_alcohol !== undefined) draft.hasAlcohol = input.lleva_alcohol
  if (input.es_envase_que_se_abre !== undefined) draft.opens = input.es_envase_que_se_abre

  if (input.unidad_racion) {
    const unit = upsertUnit(draft, input.unidad_racion)
    if (typeof unit === 'string') return unit
    draft = { ...unit.draft, portionUnit: unit.name, portionStepG: '' }
  }
  if (quitar.has('unidad_racion')) draft.portionUnit = ''
  if (input.paso_racion_g !== undefined) Object.assign(draft, { portionStepG: String(input.paso_racion_g), portionUnit: '' })
  if (quitar.has('paso_racion_g')) draft.portionStepG = ''
  if (input.unidad_compra) {
    const unit = upsertUnit(draft, input.unidad_compra)
    if (typeof unit === 'string') return unit
    draft = { ...unit.draft, purchaseUnit: unit.name, purchaseStepG: '' }
  }
  if (quitar.has('unidad_compra')) Object.assign(draft, { purchaseUnit: '', openUnit: '' })
  if (input.paso_compra_g !== undefined) {
    Object.assign(draft, { purchaseStepG: String(input.paso_compra_g), purchaseUnit: '', openUnit: '' })
  }
  if (quitar.has('paso_compra_g')) draft.purchaseStepG = ''
  if (input.unidad_interior) {
    const unit = upsertUnit(draft, input.unidad_interior)
    if (typeof unit === 'string') return unit
    draft = { ...unit.draft, openUnit: unit.name }
  }
  if (quitar.has('unidad_interior')) draft.openUnit = ''

  if (input.dias_abierto !== undefined) {
    draft.openDays = String(input.dias_abierto)
    // Decir cuántos días dura abierto es decir que se abre.
    if (draft.stockMode !== 'presence' && draft.opens === false) {
      if (input.es_envase_que_se_abre === false) return 'Si no es un envase que se abre, no lleva días abierto.'
      draft.opens = true
    }
  }
  if (quitar.has('dias_abierto')) draft.openDays = ''
  if (input.necesita_descongelar !== undefined) draft.thawNeeded = input.necesita_descongelar
  if (input.rendimiento_descongelar_pct !== undefined) {
    if (draft.stockMode === 'presence') return 'En «hay o no hay» no hay rendimiento al descongelar.'
    draft.thawYieldPct = String(input.rendimiento_descongelar_pct)
  }
  if (quitar.has('rendimiento_descongelar_pct')) draft.thawYieldPct = ''
  if (input.sitio_al_abrir) draft.openedLocation = PLACE_FROM[input.sitio_al_abrir]
  if (quitar.has('sitio_al_abrir')) draft.openedLocation = ''
  if (input.reposicion) {
    Object.assign(draft, { restockAt: String(input.reposicion.cuando_queden), restockQty: String(input.reposicion.pedir) })
  }
  if (quitar.has('reposicion')) Object.assign(draft, { restockAt: '', restockQty: '' })
  if (input.maximo_racion_g !== undefined) {
    if (draft.category !== 'protein') return 'El máximo por ración solo va en proteínas.'
    draft.maxServingG = String(input.maximo_racion_g)
  }
  if (quitar.has('maximo_racion_g')) draft.maxServingG = ''
  if (input.tipo_principal) draft.mainKind = MAIN_KIND_FROM_JSON[input.tipo_principal]
  if (quitar.has('tipo_principal')) draft.mainKind = ''
  return draft
}

// Lo que se mandaría a guardar, sin el vínculo de Mercadona (se compara aparte). Con una ficha antigua que ya no
// valida, el borrador tal cual.
function payload(draft: FoodDraft): string {
  const { data } = validateFoodDraft({ ...draft, mercadonaTouched: false })
  return JSON.stringify(data ?? { ...draft, mercadonaProduct: null, mercadonaTouched: false, usageChoice: undefined })
}

type EditResult = { updated: boolean; changed?: boolean; duplicate?: boolean; product_linked?: boolean; name?: string; linked_food_name?: string }

const CHANGED_UNDERNEATH = 'La ficha ha cambiado mientras la leía: no he tocado nada. Vuelve a consultarla y propón el cambio de nuevo.'

export async function editFoodTool(owner: Owner, input: EditFoodInput, now: Date, deps: FoodDeps = {}): Promise<Outcome> {
  const conflict = clashes(input)
  if (conflict) return fail(conflict)
  const load = deps.load ?? loadFoods
  const first = await findFood(owner, input.alimento, load)
  if (typeof first.food === 'string') return fail(first.food)
  // La versión se pide antes que la ficha con la que se trabaja: lo que cambie después se detecta al escribir.
  const state = await (deps.loadState ?? loadFoodState)(owner, first.food.id)
  const foodId = first.food.id
  const foods = await load(owner.householdId)
  const catalog = foods.filter((food) => !food.household)
  const food = catalog.find((candidate) => candidate.id === foodId)
  if (!food) return fail('Ese alimento ya no existe.')

  if (input.nombre_nuevo !== undefined) {
    const taken = foods.find((other) => other.id !== food.id && ownNameKey(other.name) === ownNameKey(input.nombre_nuevo ?? ''))
    if (taken) return fail(`Ya existe «${taken.name}»: no se cambia el nombre.`)
  }

  const applied = applyChanges(food, input)
  if (typeof applied === 'string') return fail(applied)
  let draft = applied

  const problem = foodInputConflict(input, draft.stockMode)
  if (problem) return fail(problem)
  // «Por unidades» no se guarda aparte: lo decide el nombre de la unidad de ración.
  if (input.como_se_gasta === 'por_unidades' && !isCountableUnitName(draft.portionUnit)) {
    return fail('«Por unidades» necesita una unidad de ración que se cuente (ud, huevo, rebanada, loncha, pieza…): dila o renombra la que hay.')
  }
  if (input.como_se_gasta === 'se_pesa' && isCountableUnitName(draft.portionUnit)) {
    return fail(`Mientras la ración sea «${draft.portionUnit}» se cuenta por unidades: para pesarlo, quita unidad_racion.`)
  }
  if (input.unidad_interior && draft.purchaseUnit === '' && !input.usar_formato_mercadona) {
    return fail('La unidad interior va dentro de un envase: di también la unidad de compra.')
  }

  // Producto preferido: las mismas guardas que al crear.
  const getProduct = deps.loadProduct ?? loadProduct
  const current = food.mercadonaProduct?.id ?? null
  let product = food.mercadonaProduct
  if (input.mercadona_producto_id && input.mercadona_producto_id !== current) {
    const found = await getProduct(input.mercadona_producto_id)
    if (!found || !found.published) return fail('Ese producto de Mercadona ya no está publicado en la copia. Busca otro.')
    const linked = catalog.find((other) => other.id !== food.id && other.mercadonaProduct?.id === found.id)
    if (linked && !input.vincular_aunque_ya_vinculado) {
      return fail(
        `Ese producto ya es el preferido de «${linked.name}»: pregunta si se vincula también a «${food.name}» y repite con vincular_aunque_ya_vinculado.`,
        { producto_ya_vinculado: true },
      )
    }
    product = found
    draft = { ...draft, mercadonaProduct: found, mercadonaTouched: true }
  }
  if ((input.quitar ?? []).includes('mercadona_producto_id')) {
    product = null
    draft = { ...draft, mercadonaProduct: null, mercadonaTouched: true }
  }
  if (input.usar_formato_mercadona) {
    if (!product) return fail('usar_formato_mercadona necesita un producto vinculado: pasa mercadona_producto_id.')
    const grams = productGrams(product)
    const blocker = formatBlocker(grams)
    if (grams === null || blocker) {
      return fail(`El producto no da un formato de compra usable (${blocker ?? 'sin gramos'}): pásalo en unidad_compra.`)
    }
    draft = { ...draft, ...purchaseFormatChange(draft, product, grams) }
    if (input.unidad_interior) draft = { ...draft, openUnit: input.unidad_interior.nombre.trim() }
  }
  const newProduct = product?.id ?? null

  const extras = new Set((food.extraProducts ?? []).map((extra) => extra.id))
  const add: string[] = []
  for (const id of input.tambien_sirven_anadir ?? []) {
    if (id === newProduct) return fail('Ese producto ya es el preferido: no hace falta añadirlo también.')
    if (extras.has(id)) continue
    const found = await getProduct(id)
    if (!found || !found.published) return fail('Ese producto de Mercadona ya no está publicado en la copia. Busca otro.')
    add.push(id)
  }
  if (add.length > 0 && !newProduct) {
    return fail('Sin producto preferido no se pueden añadir otros que sirvan: pasa antes mercadona_producto_id.')
  }
  const remove: string[] = []
  for (const id of input.tambien_sirven_quitar ?? []) {
    if (!extras.has(id)) return fail(`El producto ${id} no está entre los que también sirven.`)
    remove.push(id)
  }

  let join: Food | null = null
  if (input.equivalente_unir) {
    const other = pick(catalog.filter((item) => item.id !== food.id), input.equivalente_unir, 'en el catálogo')
    if (typeof other === 'string') return fail(other)
    const together = food.equivalenceGroup && food.equivalenceGroup === other.equivalenceGroup
    if (!together) join = other
  }
  const leave = Boolean(input.equivalente_salir && food.equivalenceGroup)

  const sheetChanged = payload(draft) !== payload(foodToDraft(food)) || newProduct !== current
  if (!sheetChanged && add.length === 0 && remove.length === 0 && !join && !leave) {
    return fail('No hay ningún cambio: la ficha ya está así.')
  }

  let sheet: { food: unknown; units: unknown } | null = null
  if (sheetChanged) {
    const validated = validateFoodDraft(draft)
    if (validated.error) return fail(validated.error.message)
    sheet = validated.data
  }

  const { data, error } = await writeRpc('mcp_edit_food', {
    person: owner.userId,
    hid: owner.householdId,
    fid: food.id,
    expected_version: state.version,
    food: sheet?.food ?? null,
    units: sheet?.units ?? null,
    add_products: add,
    remove_products: remove,
    join_food: join?.id ?? null,
    leave_group: leave,
    allow_linked: input.vincular_aunque_ya_vinculado ?? false,
    detail: { input },
  })
  if (error) {
    console.error('mcp', { tool: 'editar_alimento', reason: error.message })
    return fail(catalogErrorMessage(error))
  }
  const result = data as unknown as EditResult
  if (result.changed) return fail(CHANGED_UNDERNEATH)
  if (result.duplicate) return fail(`Ya existe «${result.name}»: no se cambia el nombre.`)
  if (result.product_linked) return fail(`Ese producto ya es el preferido de «${result.linked_food_name}»: no se ha cambiado nada.`)

  const synced = await (deps.resync ?? resyncPlan)(owner, now)
  // Ya está guardado: si releer falla, se responde sin el antes y después, nunca como si no se hubiera guardado.
  const after = await load(owner.householdId).then(
    (items) => items.filter((item) => !item.household),
    () => [],
  )
  const saved = after.find((item) => item.id === food.id)
  return done({
    alimento: saved?.name ?? food.name,
    ...(saved ? { cambios: diff(foodOut(food, catalog), foodOut(saved, after)) } : {}),
    ...(synced ? {} : { aviso: RESYNC_NOTE }),
  })
}

function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  return Object.fromEntries(
    Object.keys(after)
      .filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]))
      .map((field) => [field, { antes: before[field], despues: after[field] }]),
  )
}

// ── Borrar ──────────────────────────────────────────────────────────────────────────────────────────────────────────

type DeleteResult = { deleted: boolean; changed?: boolean; blocked?: boolean; state?: FoodState }

export async function deleteFoodTool(
  owner: Owner,
  input: { alimento: string; clave: string },
  now: Date,
  deps: FoodDeps = {},
): Promise<Outcome> {
  const { food } = await findFood(owner, input.alimento, deps.load ?? loadFoods)
  if (typeof food === 'string') return fail(food)
  const { data, error } = await writeRpc('mcp_delete_food', {
    person: owner.userId,
    hid: owner.householdId,
    fid: food.id,
    state_key: input.clave,
  })
  if (error) {
    console.error('mcp', { tool: 'borrar_alimento', reason: error.message })
    return fail(catalogErrorMessage(error, 'No se ha podido borrar.'))
  }
  const result = data as unknown as DeleteResult
  if (!result.deleted) {
    const state = result.state as FoodState
    return fail(
      result.blocked
        ? `No se puede borrar «${food.name}»: lo está usando algo. Hay que quitarlo de ahí antes.`
        : 'Lo que se perdería ha cambiado desde que se enseñó: no he borrado nada. Vuelve a proponerlo con esto.',
      { alimento: food.name, si_se_borra: deletionOut(state) },
    )
  }
  const synced = await (deps.resync ?? resyncPlan)(owner, now)
  return done({ borrado: food.name, ...(synced ? {} : { aviso: RESYNC_NOTE }) })
}

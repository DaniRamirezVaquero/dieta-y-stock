import { catalogErrorMessage } from '@/lib/catalogErrors'
import type { IngredientRole, QuantityBasis } from '@/lib/catalogLabels'
import { dishToDraft, fetchDishes, validateDishDraft, type Dish, type DishDraft, type IngredientDraft } from '@/lib/dishes'
import { fetchFoods, type Food } from '@/lib/foods'
import { ownNameKey } from '@/lib/ownName'
import { parseDecimal } from '@/lib/nutrition'
import { dataOf, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { diff, loadState } from './catalogState'
import { done, fail, ingredientProblem, unitIdOf, type DishIngredientInput, type Outcome } from './catalogWrite'
import { resyncPlan, RESYNC_NOTE, type Resync } from './planResync'
import { pick } from './shoppingWrite'

// Issue 474: consultar, editar y borrar un plato, con las mismas reglas que `crear_plato` y el formulario.

export const ROLE_FROM = {
  proteina_principal: 'main_protein',
  hidrato_principal: 'main_carb',
  periferico: 'peripheral',
  basico_despensa: 'staple',
} as const satisfies Record<string, IngredientRole>
export const BASIS_FROM = { por_racion: 'serving', por_tanda: 'batch' } as const satisfies Record<string, QuantityBasis>

const roleName = (role: IngredientRole) => Object.entries(ROLE_FROM).find(([, value]) => value === role)?.[0] ?? role
const basisName = (basis: QuantityBasis | null) =>
  Object.entries(BASIS_FROM).find(([, value]) => value === basis)?.[0] ?? null

export function dishOut(dish: Dish) {
  return {
    nombre: dish.name,
    admite_tandas: dish.batchFriendly,
    dias_nevera: dish.fridgeDays,
    proporcion_fija: dish.proportion
      ? {
          gramos_referencia: dish.proportion.referenceG,
          racion_min_g: dish.proportion.minTotalG,
          racion_max_g: dish.proportion.maxTotalG,
        }
      : null,
    pasos: dish.steps,
    ingredientes: dish.ingredients.map((item) => {
      const main = item.role === 'main_protein' || item.role === 'main_carb'
      return {
        alimento: item.foodName,
        rol: roleName(item.role),
        ...(main
          ? { porcentaje: item.share, minimo_racion_g: item.minAmount, maximo_racion_g: item.maxAmount }
          : { cantidad: item.amount, unidad: item.unitName }),
        ...(item.role === 'peripheral' ? { base: basisName(item.basis), cuenta_kcal: item.countsKcal } : {}),
        nota_corte: item.prep,
      }
    }),
  }
}

export type DishState = {
  name: string
  version: string
  key: string
  lose: { servings: number; stock_history: boolean }
  blockers: { diets: string[]; own_options: string[]; batches: string[] }
}

export function dishDeletionOut({ lose, blockers, key }: DishState) {
  const lost = [
    lose.servings > 0 ? `${lose.servings} raciones guardadas, con su historial` : null,
    lose.servings <= 0 && lose.stock_history ? 'Su historial de raciones guardadas' : null,
  ].filter((line) => line !== null)
  const blocking = [
    blockers.diets.length > 0 ? `Dietas: ${blockers.diets.join(', ')}` : null,
    blockers.own_options.length > 0 ? `Opciones propias: ${blockers.own_options.join(', ')}` : null,
    blockers.batches.length > 0 ? `Tandas del plan (se cocinan el ${blockers.batches.join(', ')})` : null,
  ].filter((line) => line !== null)
  return { se_pierde: lost, bloqueado_por: blocking, clave: key }
}

export type DishData = { dishes: Dish[]; foods: Food[] }
export type DishDeps = {
  load?: (householdId: string) => Promise<DishData>
  loadState?: (owner: Owner, dishId: string) => Promise<DishState>
  resync?: Resync
}

const loadData = async (householdId: string): Promise<DishData> => {
  const [dishes, foods] = await Promise.all([fetchDishes(householdId), fetchFoods(householdId)])
  return { dishes: dataOf(dishes), foods: dataOf(foods).filter((food) => !food.household) }
}
const stateOf = (owner: Owner, dishId: string) => loadState<DishState>('mcp_dish_state', owner, { did: dishId })

export async function readDishTool(owner: Owner, input: { plato: string }, deps: DishDeps = {}) {
  const { dishes } = await (deps.load ?? loadData)(owner.householdId)
  const dish = pick(dishes, input.plato, 'en la biblioteca de platos')
  if (typeof dish === 'string') return { motivo: dish }
  const state = await (deps.loadState ?? stateOf)(owner, dish.id)
  return { plato: dishOut(dish), si_se_borra: dishDeletionOut(state) }
}

export const INGREDIENT_REMOVABLE = ['cantidad', 'unidad', 'minimo_racion_g', 'maximo_racion_g', 'nota_corte'] as const

export type IngredientChange = Partial<DishIngredientInput> & {
  alimento: string
  otro_alimento?: string
  quitar?: Array<(typeof INGREDIENT_REMOVABLE)[number]>
}

export type EditDishInput = {
  plato: string
  nombre_nuevo?: string
  admite_tandas?: boolean
  dias_nevera?: number
  proporcion_fija?: { gramos_referencia: number; racion_min_g?: number; racion_max_g?: number }
  quitar_proporcion_fija?: boolean
  quitar_limites_racion?: Array<'minimo' | 'maximo'>
  pasos?: string[]
  ingredientes_anadir?: DishIngredientInput[]
  ingredientes_cambiar?: IngredientChange[]
  ingredientes_quitar?: string[]
}

const text = (value: number | undefined) => (value === undefined ? '' : String(value))
const isMain = (role: IngredientRole) => role === 'main_protein' || role === 'main_carb'

// El ingrediente del plato que se nombra (por su alimento), o por qué no se sabe cuál es.
function ingredientIndex(ingredients: IngredientDraft[], foods: readonly Food[], name: string): number | string {
  const used = ingredients.map((item) => foods.find((food) => food.id === item.foodId)).filter((food) => food !== undefined)
  const food = pick(used, name, 'entre los ingredientes del plato')
  return typeof food === 'string' ? food : ingredients.findIndex((item) => item.foodId === food.id)
}

// El ingrediente cambiado: lo que tenía más lo que llega, revisado con las reglas de crear.
function changedIngredient(item: IngredientDraft, change: IngredientChange, food: Food): IngredientDraft | string {
  const quitar = new Set(change.quitar ?? [])
  const clash = (change.quitar ?? []).filter((field) => change[field] !== undefined)
  if (clash.length > 0) return `${clash.join(', ')}: va con valor y en «quitar» a la vez. Elige una cosa.`

  const role = change.rol ?? item.role
  // Al cambiar de papel, lo que era del otro no se arrastra.
  const switched = isMain(role) !== isMain(item.role)
  const number = (value: string) => (value.trim() === '' ? undefined : (parseDecimal(value) ?? undefined))
  const kept = <T,>(value: T): T | undefined => (switched ? undefined : value)
  const amount = quitar.has('cantidad') ? undefined : (change.cantidad ?? (isMain(role) ? undefined : kept(number(item.amount))))
  const currentUnit = food.units.find((unit) => unit.id === item.unitId)?.name
  const sameFood = food.id === item.foodId
  const unidad = quitar.has('unidad') ? undefined : (change.unidad ?? (isMain(role) || !sameFood ? undefined : kept(currentUnit)))
  const base = change.base ?? (role === 'peripheral' && item.role === 'peripheral' ? item.basis : undefined)
  const share = change.porcentaje ?? (isMain(role) ? kept(number(item.share)) : undefined)
  const min = quitar.has('minimo_racion_g')
    ? undefined
    : (change.minimo_racion_g ?? (isMain(role) ? kept(number(item.minG)) : undefined))
  const max = quitar.has('maximo_racion_g')
    ? undefined
    : (change.maximo_racion_g ?? (isMain(role) ? kept(number(item.maxG)) : undefined))

  // Con otra unidad u otro alimento, el número de antes ya no dice lo mismo: hay que volver a decirlo.
  const remeasured =
    food.id !== item.foodId || (change.unidad !== undefined && unidad !== currentUnit) || quitar.has('unidad')
  if (remeasured && !isMain(role) && !switched && item.amount !== '' && change.cantidad === undefined && !quitar.has('cantidad')) {
    return `Di la cantidad de «${food.name}»${unidad ? ` en ${unidad}` : ' en gramos'}: al cambiar de alimento o de unidad no se conserva la de antes.`
  }

  const full: DishIngredientInput = {
    alimento: food.name,
    rol: role,
    cantidad: amount,
    unidad,
    base,
    porcentaje: change.porcentaje,
    minimo_racion_g: isMain(role) ? min : change.minimo_racion_g,
    maximo_racion_g: isMain(role) ? max : change.maximo_racion_g,
  }
  const problem = ingredientProblem(full, food.name)
  if (problem) return problem
  let unitId = ''
  if (unidad) {
    const unit = unitIdOf(food, unidad)
    if ('error' in unit) return unit.error
    unitId = unit.id
  }
  return {
    ...item,
    foodId: food.id,
    role,
    amount: text(amount),
    unitId,
    basis: base ?? 'serving',
    // Las principales se guardan sin esta marca: al dejar de serlo, cuentan salvo que se diga lo contrario.
    countsKcal: change.cuenta_kcal ?? (switched ? true : item.countsKcal),
    share: share === undefined ? '100' : String(share),
    minG: text(min),
    maxG: text(max),
    prep: quitar.has('nota_corte') ? '' : (change.nota_corte ?? item.prep),
  }
}

// El borrador del formulario con solo lo recibido aplicado, en gramos y sin cambiar el orden.
function applyDishChanges(dish: Dish, foods: Food[], input: EditDishInput): DishDraft | string {
  const draft = dishToDraft(dish)
  if (input.nombre_nuevo !== undefined) draft.name = input.nombre_nuevo
  if (input.admite_tandas !== undefined) draft.batchFriendly = input.admite_tandas
  if (input.dias_nevera !== undefined) draft.fridgeDays = String(input.dias_nevera)
  if (input.pasos !== undefined) draft.steps = input.pasos
  if (input.proporcion_fija) {
    if (input.quitar_proporcion_fija) return 'La proporción fija va con valor y quitada a la vez: elige una cosa.'
    Object.assign(draft, {
      fixedProportion: true,
      referenceG: String(input.proporcion_fija.gramos_referencia),
      totalMinG: text(input.proporcion_fija.racion_min_g) || draft.totalMinG,
      totalMaxG: text(input.proporcion_fija.racion_max_g) || draft.totalMaxG,
    })
  }
  if (input.quitar_proporcion_fija) draft.fixedProportion = false
  for (const limit of input.quitar_limites_racion ?? []) {
    const [sent, field] =
      limit === 'minimo'
        ? ([input.proporcion_fija?.racion_min_g, 'totalMinG'] as const)
        : ([input.proporcion_fija?.racion_max_g, 'totalMaxG'] as const)
    if (sent !== undefined) return `El ${limit} de la ración va con valor y quitado a la vez: elige una cosa.`
    draft[field] = ''
  }

  let ingredients = [...draft.ingredients]
  for (const name of input.ingredientes_quitar ?? []) {
    const index = ingredientIndex(ingredients, foods, name)
    if (typeof index === 'string') return index
    ingredients.splice(index, 1)
  }
  for (const change of input.ingredientes_cambiar ?? []) {
    const index = ingredientIndex(ingredients, foods, change.alimento)
    if (typeof index === 'string') return index
    const target = change.otro_alimento
      ? pick(foods, change.otro_alimento, 'en el catálogo')
      : foods.find((food) => food.id === ingredients[index].foodId)
    if (target === undefined) return `«${change.alimento}» ya no está en el catálogo.`
    if (typeof target === 'string') return target
    const next = changedIngredient(ingredients[index], change, target)
    if (typeof next === 'string') return next
    ingredients = ingredients.map((item, position) => (position === index ? next : item))
  }
  for (const [position, item] of (input.ingredientes_anadir ?? []).entries()) {
    const food = pick(foods, item.alimento, 'en el catálogo')
    if (typeof food === 'string') return `${food} Si falta, créalo antes con crear_alimento, con su propia confirmación.`
    const empty: IngredientDraft = {
      key: `n-${position}`, foodId: food.id, role: item.rol, amount: '', unitId: '', basis: 'serving', countsKcal: true,
      share: '100', minG: '', maxG: '', rangeUnit: null, prep: '',
    }
    const next = changedIngredient(empty, item, food)
    if (typeof next === 'string') return next
    ingredients.push(next)
  }
  return { ...draft, ingredients }
}

function payload(draft: DishDraft): string {
  const { data } = validateDishDraft(draft)
  return JSON.stringify(data ?? draft)
}

type EditResult = { updated: boolean; changed?: boolean; duplicate?: boolean; name?: string }

const CHANGED_UNDERNEATH = 'El plato ha cambiado mientras lo leía: no he tocado nada. Vuelve a consultarlo y propón el cambio de nuevo.'

export async function editDishTool(owner: Owner, input: EditDishInput, now: Date, deps: DishDeps = {}): Promise<Outcome> {
  const load = deps.load ?? loadData
  const first = await load(owner.householdId)
  const found = pick(first.dishes, input.plato, 'en la biblioteca de platos')
  if (typeof found === 'string') return fail(found)
  // La versión, antes de leer el plato con el que se trabaja.
  const state = await (deps.loadState ?? stateOf)(owner, found.id)
  const { dishes, foods } = await load(owner.householdId)
  const dish = dishes.find((candidate) => candidate.id === found.id)
  if (!dish) return fail('Ese plato ya no existe.')
  if (input.nombre_nuevo !== undefined) {
    const taken = dishes.find((other) => other.id !== dish.id && ownNameKey(other.name) === ownNameKey(input.nombre_nuevo ?? ''))
    if (taken) return fail(`Ya existe el plato «${taken.name}»: no se cambia el nombre.`)
  }

  const draft = applyDishChanges(dish, foods, input)
  if (typeof draft === 'string') return fail(draft)
  if (payload(draft) === payload(dishToDraft(dish))) return fail('No hay ningún cambio: el plato ya está así.')
  const validated = validateDishDraft(draft)
  if (validated.error) return fail(validated.error.message)

  const { data, error } = await writeRpc('mcp_edit_dish', {
    person: owner.userId,
    hid: owner.householdId,
    did: dish.id,
    expected_version: state.version,
    dish: validated.data.dish,
    ingredients: validated.data.ingredients,
    detail: { input },
  })
  if (error) {
    console.error('mcp', { tool: 'editar_plato', reason: error.message })
    return fail(catalogErrorMessage(error))
  }
  const result = data as unknown as EditResult
  if (result.changed) return fail(CHANGED_UNDERNEATH)
  if (result.duplicate) return fail(`Ya existe el plato «${result.name}»: no se cambia el nombre.`)

  const synced = await (deps.resync ?? resyncPlan)(owner, now)
  // Ya está guardado: si releer falla, se responde sin el antes y después.
  const saved = await load(owner.householdId).then(
    (after) => after.dishes.find((item) => item.id === dish.id),
    () => undefined,
  )
  return done({
    plato: saved?.name ?? dish.name,
    ...(saved ? { cambios: diff(dishOut(dish), dishOut(saved)) } : {}),
    ...(synced ? {} : { aviso: RESYNC_NOTE }),
  })
}

type DeleteResult = { deleted: boolean; blocked?: boolean; state?: DishState }

export async function deleteDishTool(
  owner: Owner,
  input: { plato: string; clave: string },
  now: Date,
  deps: DishDeps = {},
): Promise<Outcome> {
  const { dishes } = await (deps.load ?? loadData)(owner.householdId)
  const dish = pick(dishes, input.plato, 'en la biblioteca de platos')
  if (typeof dish === 'string') return fail(dish)
  const { data, error } = await writeRpc('mcp_delete_dish', {
    person: owner.userId,
    hid: owner.householdId,
    did: dish.id,
    state_key: input.clave,
  })
  if (error) {
    console.error('mcp', { tool: 'borrar_plato', reason: error.message })
    return fail(catalogErrorMessage(error, 'No se ha podido borrar.'))
  }
  const result = data as unknown as DeleteResult
  if (!result.deleted) {
    return fail(
      result.blocked
        ? `No se puede borrar «${dish.name}»: lo está usando algo. Hay que quitarlo de ahí antes.`
        : 'Lo que se perdería ha cambiado desde que se enseñó: no he borrado nada. Vuelve a proponerlo con esto.',
      { plato: dish.name, si_se_borra: dishDeletionOut(result.state as DishState) },
    )
  }
  const synced = await (deps.resync ?? resyncPlan)(owner, now)
  return done({ borrado: dish.name, ...(synced ? {} : { aviso: RESYNC_NOTE }) })
}

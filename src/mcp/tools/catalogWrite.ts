import type { FoodCategory, FoodKeeping, IngredientRole, QuantityBasis, StorageLocation, StoreKind } from '@/lib/catalogLabels'
import { catalogErrorMessage } from '@/lib/catalogErrors'
import type { MealType } from '@/lib/dietLabels'
import { LIGHT_MEALS } from '@/lib/dietOptions'
import { fetchDishes, validateDishDraft, type Dish, type DishDraft } from '@/lib/dishes'
import { emptyFoodDraft, fetchFoods, validateFoodDraft, type Food, type FoodDraft } from '@/lib/foods'
import { MAIN_KIND_FROM_JSON, type MainKindJson } from '@/lib/mainKinds'
import type { MercadonaSearchScope } from '@/lib/mercadona'
import {
  productFormatText,
  productGrams,
  toMercadonaProduct,
  PRODUCT_COLUMNS,
  type MercadonaProduct,
  type ProductRowInput,
} from '@/lib/mercadonaFormat'
import { fetchOwnOptions, missingMains, missingMainsText, ownNameKey, validateOwnOption, type OwnOption } from '@/lib/ownOption'
import { formatBlocker, purchaseFormatChange } from '@/lib/productDraft'
import { supabase } from '@/lib/supabase'
import { normalizeSearch } from '@/lib/text'
import { dataOf, round, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { pick } from './shoppingWrite'

// Issue 285: buscar en Mercadona (lectura) y crear alimento, plato y opción propia (escritura confirmada y auditada).
// La validación es la de la app (`validateFoodDraft`, `validateDishDraft`, `validateOwnOption`) y la escritura va por
// RPC `mcp_create_*`, que reutilizan `save_food`/`save_dish`/`create_own_option`. Idempotencia: nombre normalizado
// (sin tildes ni mayúsculas); repetir la llamada devuelve lo ya creado sin duplicar. Sin macros ni cantidades
// inventadas: lo que no consta se pregunta antes, no se rellena aquí.

export type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
export const fail = (motivo: string, detalle?: unknown): Outcome => ({ hecho: false, motivo, ...(detalle ? { detalle } : {}) })
export const done = (detalle: Record<string, unknown>): Outcome => ({ hecho: true, detalle })

export type CatalogData = { foods: Food[]; dishes: Dish[]; ownOptions: OwnOption[] }
export type LoadCatalog = (householdId: string) => Promise<CatalogData>

export const loadCatalog: LoadCatalog = async (householdId) => {
  const [foods, dishes, ownOptions] = await Promise.all([
    fetchFoods(householdId, { withHousehold: true }),
    fetchDishes(householdId),
    fetchOwnOptions(householdId),
  ])
  return { foods: dataOf(foods), dishes: dataOf(dishes), ownOptions: dataOf(ownOptions) }
}

type RpcResult = { created?: boolean; duplicate?: boolean; product_linked?: boolean; id?: string; name?: string; option_id?: string | null; linked_food_id?: string; linked_food_name?: string; product_id?: string }

async function callCreate(name: string, args: Record<string, unknown>): Promise<{ data: RpcResult | null; error: string | null }> {
  const { data, error } = await writeRpc(name, args)
  if (!error) return { data: data as RpcResult, error: null }
  console.error('mcp', { tool: name, reason: error.message })
  return { data: null, error: catalogErrorMessage(error, 'No se ha podido guardar.') }
}

// ── Buscar en Mercadona ─────────────────────────────────────────────────────────────────────────────────────────────

export const MERCADONA_SEARCH_MAX = 5

export type SearchMercadona = (query: string, limit: number, scope: MercadonaSearchScope) => Promise<MercadonaProduct[]>

// La misma copia y la misma búsqueda que la app (`search_mercadona_products`), por GET para que pase la barrera de
// solo lectura. La consulta se normaliza igual que en `searchMercadonaProducts`. El ámbito va siempre explícito:
// sin él la RPC cae en 'food' y los productos de casa (toallitas, lavaparabrisas…) no aparecen nunca.
const searchMercadona: SearchMercadona = async (query, limit, scope) => {
  const q = normalizeSearch(query)
  if (q.length < 2) return []
  const { data, error } = await supabase.rpc('search_mercadona_products', { q, lim: limit, scope }, { get: true })
  if (error) throw new Error(error.message)
  return (data as unknown as ProductRowInput[]).map(toMercadonaProduct)
}

// Solo campos que la copia realmente tiene: sin precio, sin marca aparte y sin macros. La foto va siempre que la
// fuente la tenga, y su ausencia se señala (`con_imagen: false`): sin verla no se vincula a ciegas.
export function mercadonaCandidateOut(product: MercadonaProduct) {
  const grams = productGrams(product)
  return {
    id: product.id,
    nombre: product.name,
    envase: product.packaging,
    thumbnail_url: product.thumbnailUrl,
    con_imagen: product.thumbnailUrl !== null,
    formato: productFormatText(product) || null,
    formato_tamano: product.sizeFormat,
    tamano_unidad: product.unitSize,
    num_unidades: product.totalUnits,
    nombre_unidad: product.unitName,
    tamano_pack: product.packSize,
    peso_escurrido: product.drainedWeight,
    tamano_aproximado: product.approx,
    es_pack: product.isPack,
    ean: product.ean,
    // Solo si el formato es kg/l (escurrido si consta); en «ud» o sin tamaño queda nulo y hay que preguntarlo.
    gramos_unidad_compra: grams === null ? null : round(grams, 1),
  }
}

export async function searchMercadonaTool(
  input: { texto: string; limite?: number; ambito?: MercadonaSearchScope },
  search: SearchMercadona = searchMercadona,
): Promise<{ candidatos: ReturnType<typeof mercadonaCandidateOut>[]; aviso?: string }> {
  const limit = Math.min(Math.max(input.limite ?? MERCADONA_SEARCH_MAX, 1), MERCADONA_SEARCH_MAX)
  const products = await search(input.texto, limit, input.ambito ?? 'food')
  const candidatos = products.slice(0, limit).map(mercadonaCandidateOut)
  return {
    candidatos,
    ...(candidatos.length === 0
      ? {
          aviso:
            input.ambito === 'household' || input.ambito === 'all'
              ? 'Sin resultados en la copia de Mercadona con ese ámbito: prueba con otro nombre o con ámbito «all».'
              : 'Sin resultados en la copia de Mercadona: se puede crear el alimento sin vínculo, con los datos a mano.',
        }
      : candidatos.some((candidate) => !candidate.con_imagen)
        ? { aviso: 'Algún candidato no tiene imagen en la fuente: identifícalo solo por nombre y formato, o pregunta.' }
        : {}),
  }
}

export type LoadProduct = (productId: string) => Promise<(MercadonaProduct & { published: boolean }) | null>

export const loadProduct: LoadProduct = async (productId) => {
  const { data, error } = await supabase
    .from('mercadona_products')
    .select(`${PRODUCT_COLUMNS}, published`)
    .eq('id', productId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const row = data as unknown as ProductRowInput & { published: boolean }
  return { ...toMercadonaProduct(row), published: row.published }
}

// ── Crear un alimento ───────────────────────────────────────────────────────────────────────────────────────────────

export type UnitInput = { nombre: string; gramos: number }

export type CreateFoodInput = {
  nombre: string
  categoria: FoodCategory
  kcal: number
  proteina_g: number
  hidratos_g: number
  grasa_g: number
  tienda: StoreKind
  sitio: StorageLocation
  basico_despensa: boolean
  conservacion: FoodKeeping
  // «por_unidades» es el preset de la ficha: se guarda `weighed` + unidad de ración contable, sin modo nuevo.
  como_se_gasta: 'weighed' | 'units' | 'by_pack' | 'presence'
  unidad_racion?: UnitInput
  paso_racion_g?: number
  unidad_compra?: UnitInput
  paso_compra_g?: number
  unidad_interior?: UnitInput
  dias_abierto?: number
  necesita_descongelar?: boolean
  rendimiento_descongelar_pct?: number
  sitio_al_abrir?: StorageLocation
  reposicion?: { cuando_queden: number; pedir: number }
  maximo_racion_g?: number
  tipo_principal?: MainKindJson
  unidades_caseras?: UnitInput[]
  mercadona_producto_id?: string
  usar_formato_mercadona?: boolean
  vincular_aunque_ya_vinculado?: boolean
}

const numText = (value: number | undefined): string => (value === undefined ? '' : String(value))

// Lo que se contradice dentro de una misma petición, igual al crear que al editar. `mode`: cómo se gasta al guardar.
export function foodInputConflict(
  input: Pick<CreateFoodInput, 'reposicion' | 'unidad_racion' | 'paso_racion_g' | 'unidad_compra' | 'paso_compra_g' | 'usar_formato_mercadona'>,
  mode: CreateFoodInput['como_se_gasta'],
): string | null {
  if (input.reposicion && mode !== 'by_pack') return 'La reposición por mínimo solo va con «por envases».'
  if (input.unidad_racion && input.paso_racion_g !== undefined) {
    return 'La ración va por unidad o por paso en gramos, no por las dos cosas.'
  }
  if (input.unidad_compra && input.paso_compra_g !== undefined) {
    return 'La compra va por unidad o por múltiplo en gramos, no por las dos cosas.'
  }
  if (input.usar_formato_mercadona && input.unidad_compra) {
    return 'Elige una cosa: unidad_compra escrita por ti o usar_formato_mercadona, no las dos.'
  }
  return null
}

// Junta las unidades caseras con las de ración/compra/interior: mismo nombre normalizado y mismos gramos = una sola;
// mismos nombre y gramos distintos = error claro, sin escribir.
function mergeUnits(input: CreateFoodInput): { units: FoodDraft['units'] } | { error: string } {
  const wanted: Array<{ unit: UnitInput; mark?: 'envase' | 'portion' }> = [
    ...(input.unidades_caseras ?? []).map((unit) => ({ unit })),
    ...(input.unidad_racion ? [{ unit: input.unidad_racion, mark: 'portion' as const }] : []),
    ...(input.unidad_compra
      ? [{ unit: input.unidad_compra, ...(input.como_se_gasta === 'by_pack' ? { mark: 'envase' as const } : {}) }]
      : []),
    ...(input.unidad_interior ? [{ unit: input.unidad_interior }] : []),
  ]
  const byKey = new Map<string, FoodDraft['units'][number]>()
  for (const { unit, mark } of wanted) {
    const name = unit.nombre.trim()
    const key = ownNameKey(name)
    const existing = byKey.get(key)
    if (existing && Number(existing.grams) !== unit.gramos) {
      return { error: `La unidad «${name}» va con dos gramos distintos (${existing.grams} y ${unit.gramos}): deja uno.` }
    }
    byKey.set(key, {
      key: existing?.key ?? `u-${key}`,
      name: existing?.name ?? name,
      grams: String(unit.gramos),
      ...(existing?.envase || mark === 'envase' ? { envase: true } : {}),
      ...(existing?.portion || mark === 'portion' ? { portion: true } : {}),
    })
  }
  return { units: [...byKey.values()] }
}

export async function createFoodTool(
  owner: Owner,
  input: CreateFoodInput,
  deps: { load?: LoadCatalog; loadProduct?: LoadProduct } = {},
): Promise<Outcome> {
  const load = deps.load ?? loadCatalog
  const { foods } = await load(owner.householdId)
  const duplicate = foods.find((food) => ownNameKey(food.name) === ownNameKey(input.nombre))
  if (duplicate) {
    return fail(`Ya existe «${duplicate.name}» en el catálogo: no se crea otro. Pregunta si se usa ese.`, {
      ya_existia: true,
      alimento: { id: duplicate.id, nombre: duplicate.name },
    })
  }

  let product: MercadonaProduct | null = null
  if (input.mercadona_producto_id) {
    const found = await (deps.loadProduct ?? loadProduct)(input.mercadona_producto_id)
    if (!found || !found.published) {
      return fail('Ese producto de Mercadona ya no está publicado en la copia: no se crea el alimento a medias. Busca otro o créalo sin vínculo.')
    }
    product = found
    const linked = foods.find((food) => food.mercadonaProduct?.id === product?.id)
    if (linked && !input.vincular_aunque_ya_vinculado) {
      return fail(
        `Ese producto ya es el preferido de «${linked.name}»: no se mueve el vínculo en silencio. Pregunta si se vincula también a «${input.nombre.trim()}» y repite con vincular_aunque_ya_vinculado.`,
        { producto_ya_vinculado: true, alimento: { id: linked.id, nombre: linked.name }, mercadona_producto_id: product.id },
      )
    }
  } else if (input.usar_formato_mercadona) {
    return fail('usar_formato_mercadona necesita mercadona_producto_id: busca primero el producto y propón el candidato.')
  }
  const conflict = foodInputConflict(input, input.como_se_gasta)
  if (conflict) return fail(conflict)
  if (input.unidad_interior && !input.unidad_compra && !input.usar_formato_mercadona) {
    return fail('La unidad interior va dentro de un envase: di también la unidad de compra.')
  }

  const merged = mergeUnits(input)
  if ('error' in merged) return fail(merged.error)

  let draft: FoodDraft = {
    ...emptyFoodDraft(),
    name: input.nombre,
    category: input.categoria,
    kcal: String(input.kcal),
    protein: String(input.proteina_g),
    carbs: String(input.hidratos_g),
    fat: String(input.grasa_g),
    store: input.tienda,
    location: input.sitio,
    isStaple: input.basico_despensa,
    keeping: input.conservacion,
    stockMode: input.como_se_gasta === 'units' ? 'weighed' : input.como_se_gasta,
    usageChoice: input.como_se_gasta === 'units' ? 'units' : 'weighed',
    openDays: numText(input.dias_abierto),
    thawNeeded: input.necesita_descongelar ?? true,
    thawYieldPct: numText(input.rendimiento_descongelar_pct),
    openedLocation: input.sitio_al_abrir ?? '',
    maxServingG: numText(input.maximo_racion_g),
    mainKind: input.tipo_principal ? MAIN_KIND_FROM_JSON[input.tipo_principal] : '',
    portionStepG: numText(input.paso_racion_g),
    portionUnit: input.unidad_racion?.nombre.trim() ?? '',
    purchaseStepG: numText(input.paso_compra_g),
    purchaseUnit: input.unidad_compra?.nombre.trim() ?? '',
    openUnit: input.unidad_interior?.nombre.trim() ?? '',
    restockAt: input.reposicion ? String(input.reposicion.cuando_queden) : '',
    restockQty: input.reposicion ? String(input.reposicion.pedir) : '',
    mercadonaProduct: product,
    mercadonaTouched: product !== null,
    units: merged.units,
  }

  // El formato de compra del producto solo entra si se pide expresamente en la propuesta confirmada, y solo si los
  // gramos constan y encajan (como en la ficha, con su unidad interior sellada en multipacks).
  if (input.usar_formato_mercadona && product) {
    const grams = productGrams(product)
    const blocker = formatBlocker(grams)
    if (grams === null || blocker) {
      return fail(
        `El producto no da un formato de compra usable (${blocker ?? 'sin gramos'}): pregunta el formato y pásalo en unidad_compra, sin inventarlo.`,
      )
    }
    draft = { ...draft, ...purchaseFormatChange(draft, product, grams) }
    if (input.unidad_interior) draft = { ...draft, openUnit: input.unidad_interior.nombre.trim() }
    // «Por envases»: el envase es la unidad de compra que acaba de ponerse.
    if (input.como_se_gasta === 'by_pack') {
      draft = {
        ...draft,
        units: draft.units.map((unit) =>
          ownNameKey(unit.name) === ownNameKey(draft.purchaseUnit) ? { ...unit, envase: true } : unit,
        ),
      }
    }
  }

  const validated = validateFoodDraft(draft)
  if (validated.error) return fail(validated.error.message)

  const { data, error } = await callCreate('mcp_create_food', {
    person: owner.userId,
    hid: owner.householdId,
    food: validated.data.food,
    units: validated.data.units,
    allow_linked: input.vincular_aunque_ya_vinculado ?? false,
  })
  if (error || !data) return fail(error ?? 'No se ha podido guardar.')
  if (data.duplicate) {
    return fail(`Ya existe «${data.name}» en el catálogo: no se crea otro. Pregunta si se usa ese.`, {
      ya_existia: true,
      alimento: { id: data.id, nombre: data.name },
    })
  }
  if (data.product_linked) {
    return fail(
      `Ese producto ya es el preferido de «${data.linked_food_name}»: no se mueve el vínculo en silencio. Pregunta y repite con vincular_aunque_ya_vinculado si se vincula también.`,
      { producto_ya_vinculado: true, alimento: { id: data.linked_food_id, nombre: data.linked_food_name } },
    )
  }
  return done({
    alimento: { id: data.id, nombre: data.name },
    ...(product ? { mercadona_producto_id: product.id, producto: product.name } : {}),
    ...(draft.purchaseUnit ? { se_compra_por: draft.purchaseUnit } : {}),
    ...(draft.openUnit ? { unidad_interior: draft.openUnit } : {}),
  })
}

// ── Crear un plato ──────────────────────────────────────────────────────────────────────────────────────────────────

export type DishIngredientInput = {
  alimento: string
  rol: IngredientRole
  cantidad?: number
  unidad?: string
  base?: QuantityBasis
  cuenta_kcal?: boolean
  porcentaje?: number
  minimo_racion_g?: number
  maximo_racion_g?: number
  nota_corte?: string
}

export type CreateDishInput = {
  nombre: string
  admite_tandas: boolean
  dias_nevera: number
  proporcion_fija?: { gramos_referencia: number; racion_min_g?: number; racion_max_g?: number }
  pasos?: string[]
  ingredientes: DishIngredientInput[]
}

const isMain = (rol: IngredientRole) => rol === 'main_protein' || rol === 'main_carb'

// El id de la unidad casera con ese nombre, o por qué no vale.
export function unitIdOf(food: Food, name: string): { id: string } | { error: string } {
  const unit = food.units.find((candidate) => ownNameKey(candidate.name) === ownNameKey(name))
  if (unit) return { id: unit.id }
  const known = food.units.map((candidate) => candidate.name).join(', ')
  return { error: `«${food.name}» no tiene una unidad «${name}»${known ? ` (tiene: ${known})` : ''}: usa gramos o crea la unidad en su ficha.` }
}

// Qué lleva cada papel de un ingrediente, igual al crear que al editar.
export function ingredientProblem(item: DishIngredientInput, name: string): string | null {
  if (isMain(item.rol)) {
    if (item.cantidad !== undefined || item.unidad || item.base) {
      return `«${name}» es principal: no lleva cantidad fija (la calcula la app); como mucho, rango por ración y porcentaje.`
    }
  } else if (item.rol === 'peripheral') {
    if (item.cantidad === undefined || item.cantidad <= 0) {
      return `Pon la cantidad de «${name}» (periférico): mayor que 0, en gramos o en su unidad.`
    }
    if (!item.base) return `Di la base de «${name}»: por ración o por tanda.`
    if (item.porcentaje !== undefined || item.minimo_racion_g !== undefined || item.maximo_racion_g !== undefined) {
      return `«${name}» es periférico: sin porcentaje ni rango por ración.`
    }
  } else {
    if (item.base) return `«${name}» es básico de despensa: no lleva base por ración ni por tanda.`
    if (item.cantidad !== undefined && item.cantidad <= 0) return `Revisa la cantidad de «${name}»: mayor que 0.`
    if (item.unidad && item.cantidad === undefined) return `Pon la cantidad de «${name}» en su unidad, o quita la unidad.`
  }
  return null
}

export async function createDishTool(
  owner: Owner,
  input: CreateDishInput,
  deps: { load?: LoadCatalog } = {},
): Promise<Outcome> {
  const { foods, dishes } = await (deps.load ?? loadCatalog)(owner.householdId)
  const duplicate = dishes.find((dish) => ownNameKey(dish.name) === ownNameKey(input.nombre))
  if (duplicate) {
    return fail(`Ya existe el plato «${duplicate.name}»: no se crea otro. Pregunta si se usa ese.`, {
      ya_existia: true,
      plato: { id: duplicate.id, nombre: duplicate.name },
    })
  }
  if (input.ingredientes.length === 0) return fail('Un plato lleva al menos un ingrediente.')

  // Varias principales del mismo papel: el reparto se dice entero, no se reparte a partes iguales en silencio.
  for (const rol of ['main_protein', 'main_carb'] as const) {
    const group = input.ingredientes.filter((item) => item.rol === rol)
    if (group.length > 1 && group.some((item) => item.porcentaje === undefined)) {
      return fail('Con varias principales del mismo papel, cada una lleva su porcentaje de reparto (suman 100).')
    }
  }

  const catalog = foods.filter((food) => !food.household)
  const ingredients: DishDraft['ingredients'] = []
  for (const [index, item] of input.ingredientes.entries()) {
    const food = pick(catalog, item.alimento, 'en el catálogo')
    if (typeof food === 'string') {
      return fail(`${food} Si falta, créalo antes con crear_alimento, con su propia confirmación.`)
    }
    if (ingredients.some((other) => other.foodId === food.id)) {
      return fail(`«${food.name}» está dos veces en el plato: déjalo una vez.`)
    }
    let unitId = ''
    if (item.unidad) {
      const unit = unitIdOf(food, item.unidad)
      if ('error' in unit) return fail(unit.error)
      unitId = unit.id
    }
    const problem = ingredientProblem(item, food.name)
    if (problem) return fail(problem)
    ingredients.push({
      key: `i-${index}`,
      foodId: food.id,
      role: item.rol,
      amount: numText(item.cantidad),
      unitId,
      basis: item.base ?? 'serving',
      countsKcal: item.cuenta_kcal ?? true,
      share: item.porcentaje === undefined ? '100' : String(item.porcentaje),
      minG: numText(item.minimo_racion_g),
      maxG: numText(item.maximo_racion_g),
      rangeUnit: null,
      prep: item.nota_corte ?? '',
    })
  }

  const draft: DishDraft = {
    name: input.nombre,
    batchFriendly: input.admite_tandas,
    fridgeDays: String(input.dias_nevera),
    steps: input.pasos ?? [],
    ingredients,
    ...(input.proporcion_fija
      ? {
          fixedProportion: true,
          referenceG: String(input.proporcion_fija.gramos_referencia),
          totalMinG: numText(input.proporcion_fija.racion_min_g),
          totalMaxG: numText(input.proporcion_fija.racion_max_g),
        }
      : {}),
  }
  const validated = validateDishDraft(draft)
  if (validated.error) return fail(validated.error.message)

  const { data, error } = await callCreate('mcp_create_dish', {
    person: owner.userId,
    hid: owner.householdId,
    dish: validated.data.dish,
    ingredients: validated.data.ingredients,
  })
  if (error || !data) return fail(error ?? 'No se ha podido guardar.')
  if (data.duplicate) {
    return fail(`Ya existe el plato «${data.name}»: no se crea otro. Pregunta si se usa ese.`, {
      ya_existia: true,
      plato: { id: data.id, nombre: data.name },
    })
  }
  return done({ plato: { id: data.id, nombre: data.name }, ingredientes: ingredients.length })
}

// ── Crear una opción propia ─────────────────────────────────────────────────────────────────────────────────────────

export type OwnElementInput =
  | { plato: string }
  | { alimento: string; cantidad: number; unidad?: string; base: 'serving' }

export type CreateOwnOptionInput = {
  nombre: string
  comida: MealType
  descripcion?: string
  elementos: OwnElementInput[]
  sirve_cena_ligera?: boolean
}

export async function createOwnOptionTool(
  owner: Owner,
  input: CreateOwnOptionInput,
  deps: { load?: LoadCatalog } = {},
): Promise<Outcome> {
  const { foods, dishes, ownOptions } = await (deps.load ?? loadCatalog)(owner.householdId)
  const duplicate = ownOptions.find(
    (option) => option.meal === input.comida && ownNameKey(option.name) === ownNameKey(input.nombre),
  )
  if (duplicate) {
    return fail(`Ya hay una opción propia «${duplicate.name}» para esa comida: no se crea otra. Se puede asignar esa.`, {
      ya_existia: true,
      opcion: { id: duplicate.id, nombre: duplicate.name },
    })
  }
  if (input.elementos.length === 0) return fail('Una opción lleva al menos un plato o un alimento suelto.')
  if (input.sirve_cena_ligera && input.comida !== 'dinner') {
    return fail('«Sirve como cena ligera» solo va en opciones de cena.')
  }

  const catalog = foods.filter((food) => !food.household)
  const items: Array<{ key: string; target: `dish:${string}` | `food:${string}`; amount: string; unitId: string }> = []
  const chosenDishes: Dish[] = []
  for (const [index, element] of input.elementos.entries()) {
    if ('plato' in element) {
      const dish = pick(dishes, element.plato, 'en la biblioteca de platos')
      if (typeof dish === 'string') return fail(`${dish} Si falta, créalo antes con crear_plato, con su propia confirmación.`)
      if (chosenDishes.some((other) => other.id === dish.id)) return fail(`El plato «${dish.name}» está dos veces en la opción.`)
      chosenDishes.push(dish)
      items.push({ key: `e-${index}`, target: `dish:${dish.id}`, amount: '', unitId: '' })
    } else {
      // Como en el formulario: en almuerzo y cena no entran alimentos sueltos nuevos, van dentro de un plato.
      if (!LIGHT_MEALS.includes(input.comida)) {
        return fail(
          'En almuerzo y cena no se añaden alimentos sueltos: crea un plato con ese alimento (crear_plato) y pon el plato en la opción.',
        )
      }
      if (!Number.isFinite(element.cantidad) || element.cantidad <= 0) {
        return fail(`Pon la cantidad por ración de «${element.alimento}»: mayor que 0, sin inventarla.`)
      }
      const food = pick(catalog, element.alimento, 'en el catálogo')
      if (typeof food === 'string') return fail(`${food} Si falta, créalo antes con crear_alimento, con su propia confirmación.`)
      let unitId = ''
      if (element.unidad) {
        const unit = unitIdOf(food, element.unidad)
        if ('error' in unit) return fail(unit.error)
        unitId = unit.id
      }
      items.push({ key: `e-${index}`, target: `food:${food.id}`, amount: String(element.cantidad), unitId })
    }
  }

  // En almuerzo y cena, proteína e hidrato principales entre sus platos (la regla actual de opciones propias).
  if (!LIGHT_MEALS.includes(input.comida)) {
    const missing = missingMains(items, dishes)
    if (missing.protein || missing.carb) {
      return fail(`A la opción le falta ${missingMainsText(missing)} entre sus platos.`)
    }
  }

  const validated = validateOwnOption({ name: input.nombre, allDays: false, items }, catalog)
  if (validated.error) return fail(validated.error.message)
  const rpcItems = validated.data.items.map((item) =>
    'dishId' in item ? { dish_id: item.dishId } : { food_id: item.foodId, amount: item.amount, unit_id: item.unitId },
  )

  const { data, error } = await callCreate('mcp_create_own_option', {
    person: owner.userId,
    hid: owner.householdId,
    for_meal: input.comida,
    name: validated.data.name,
    description: input.descripcion ?? '',
    items: rpcItems,
    light_dinner: input.sirve_cena_ligera ?? false,
  })
  if (error || !data) return fail(error ?? 'No se ha podido guardar.')
  if (data.duplicate) {
    return fail(`Ya hay una opción propia «${data.name}» para esa comida: no se crea otra. Se puede asignar esa.`, {
      ya_existia: true,
      opcion: { id: data.id, nombre: data.name },
    })
  }
  return done({
    opcion: { id: data.id, nombre: data.name },
    comida: input.comida,
    elementos: items.length,
    siguiente: 'Para ponerla en el plan, asignar_opcion_propia con su propia confirmación.',
  })
}

import { isGramName, type Catalog, type GroupedFoods } from '@/lib/dietImport'
import type { DietFile } from '@/lib/dietSchema'
import { foodKey } from '@/lib/foodNames'
import type { Food } from '@/lib/foods'
import { GENERIC_UNITS, genericFor, groupOf, isGroupWord, type GenericGroup } from '@/lib/genericFoods'
import { normalizeSearch } from '@/lib/text'

type Slot = DietFile['comidas'][number]
type Option = Slot['opciones'][number]
type Element = Option['elementos'][number]
type Amount = { alimento: string; cantidad: number | null; unidad?: string | null }

// «ud», «piezas»…: cuentan piezas. En fruta y pan de tostada una pieza es una unidad del genérico.
const COUNT_UNITS = new Set(['ud', 'uds', 'unidad', 'unidades', 'pieza', 'piezas'])
const PIECE_GROUPS: ReadonlySet<GenericGroup> = new Set(['fruit', 'toastBread'])
// Sin unidad, un número entero pequeño de fruta son piezas («2» de manzana), no gramos.
const MAX_BARE_PIECES = 10
// Lo que pesa menos que esta parte de una pieza del genérico («10 cerezas») se cuenta en gramos, no en piezas.
const SMALL_PIECE_SHARE = 0.5

type Context = {
  file: DietFile
  catalog: Catalog
  // Unidades del genérico que el catálogo no tiene y la dieta necesita (clave = grupo).
  missingUnits: Map<GenericGroup, Food>
  // Por nombre del genérico, lo que se ha juntado en él (clave = nombre normalizado).
  grouped: Map<string, Map<string, string>>
  changes: number
}

const sameFood = (a: string, b: string) => foodKey(a) === foodKey(b)
// Aquí solo vale el nombre exacto: con sinónimos, «10 ud» de cerezas pasaría por 10 piezas de fruta.
const hasUnit = (food: Food, name: string) => food.units.some((unit) => normalizeSearch(unit.name) === normalizeSearch(name))

// El grupo de un nombre, solo si la casa tiene su genérico.
function availableGroup(context: Context, name: string): GenericGroup | null {
  const group = groupOf(name)
  return group && genericFor(group, context.catalog.foods) ? group : null
}

// Gramos de una unidad de un alimento: del catálogo o de lo que declara la propia dieta.
function unitGrams(context: Context, foodName: string, unitName: string): number | null {
  const wanted = normalizeSearch(unitName)
  const named = (name: string) => normalizeSearch(name) === wanted
  const catalogUnit = context.catalog.foods.find((food) => sameFood(food.name, foodName))?.units.find((unit) => named(unit.name))
  const declared = context.file.alimentos_nuevos
    .find((food) => sameFood(food.nombre, foodName))
    ?.unidades.find((unit) => named(unit.nombre))
  const added = context.file.unidades_nuevas.find((unit) => sameFood(unit.alimento, foodName) && named(unit.nombre))
  return catalogUnit?.grams ?? declared?.gramos ?? added?.gramos ?? null
}

// Gramos de la pieza de un alimento si es mucho menor que la del genérico; null = vale como una pieza.
function smallPieceGrams(context: Context, foodName: string, group: GenericGroup): number | null {
  for (const unit of COUNT_UNITS) {
    const grams = unitGrams(context, foodName, unit)
    if (grams !== null) return grams < GENERIC_UNITS[group].grams * SMALL_PIECE_SHARE ? grams : null
  }
  return null
}

const inGrams = (cantidad: number, grams: number) => ({ cantidad: Math.round(cantidad * grams * 10) / 10, unidad: null })

// La cantidad de un alimento del grupo, escrita para su genérico.
function genericAmount(context: Context, item: Amount, group: GenericGroup): Pick<Amount, 'cantidad' | 'unidad'> {
  const food = genericFor(group, context.catalog.foods) as Food
  const own = GENERIC_UNITS[group].name
  const { cantidad } = item
  const unit = item.unidad?.trim() || null
  const inOwnUnit = () => {
    if (!hasUnit(food, own)) context.missingUnits.set(group, food)
    return { cantidad, unidad: own }
  }

  const asPieces = () => {
    const small = smallPieceGrams(context, item.alimento, group)
    return small === null ? inOwnUnit() : inGrams(cantidad as number, small)
  }

  if (cantidad === null) return { cantidad: null, unidad: null }
  if (isGramName(unit)) {
    const bare = unit === null && PIECE_GROUPS.has(group) && Number.isInteger(cantidad) && cantidad <= MAX_BARE_PIECES
    return bare ? asPieces() : { cantidad, unidad: null }
  }
  const name = unit as string
  if (normalizeSearch(name) === normalizeSearch(own)) return inOwnUnit()
  const declaredForGeneric = context.file.unidades_nuevas.some(
    (added) => sameFood(added.alimento, food.name) && normalizeSearch(added.nombre) === normalizeSearch(name),
  )
  if (hasUnit(food, name) || declaredForGeneric) return { cantidad, unidad: name }
  if (PIECE_GROUPS.has(group) && COUNT_UNITS.has(normalizeSearch(name))) return asPieces()
  // Otra medida («3 ud» de nueces, «1 taza» de fresas): se conserva el peso si se sabe cuánto es.
  const grams = unitGrams(context, item.alimento, name)
  return grams === null ? inOwnUnit() : inGrams(cantidad, grams)
}

function toGeneric<T extends Amount>(context: Context, item: T, group: GenericGroup): T {
  const food = genericFor(group, context.catalog.foods) as Food
  return { ...item, ...genericAmount(context, item, group), alimento: food.name }
}

// Apunta qué nombres han quedado en el genérico, sin repetirlos ni contar el propio genérico.
function rememberGrouped(context: Context, group: GenericGroup, names: string[]) {
  const generic = (genericFor(group, context.catalog.foods) as Food).name
  const known = context.grouped.get(generic) ?? new Map<string, string>()
  for (const name of names) {
    const key = foodKey(name)
    if (key !== foodKey(generic) && !known.has(key)) known.set(key, name)
  }
  context.grouped.set(generic, known)
}

// Un nombre de grupo («fruta de temporada») pasa siempre a su genérico.
function renameGroupWord<T extends { alimento?: string | null; cantidad: number | null; unidad?: string | null }>(
  context: Context,
  item: T,
): T {
  const name = item.alimento
  if (!name || !isGroupWord(name)) return item
  const group = availableGroup(context, name)
  if (!group) return item
  const next = toGeneric(context, { ...item, alimento: name }, group)
  const changed = next.alimento !== name || next.cantidad !== item.cantidad || (next.unidad ?? null) !== (item.unidad ?? null)
  if (changed) context.changes += 1
  return next
}

// El grupo común de unos nombres; null si alguno no tiene o no coinciden.
function sharedGroup(context: Context, names: Array<string | null | undefined>): GenericGroup | null {
  const groups = names.map((name) => (name ? availableGroup(context, name) : null))
  return groups.every((group) => group === groups[0]) ? (groups[0] ?? null) : null
}

// «Plátano u otra fruta» dentro de un elemento: si todo es del mismo grupo, un solo genérico sin alternativas.
function mergeAlternatives(context: Context, element: Element): Element {
  if (element.alternativas.length === 0) return element
  const group = sharedGroup(context, [element, ...element.alternativas].map((choice) => choice.alimento))
  if (!group) return element
  context.changes += 1
  rememberGrouped(context, group, [element, ...element.alternativas].map((choice) => choice.alimento as string))
  return toGeneric(context, { ...element, alimento: element.alimento as string, alternativas: [] }, group)
}

function prepareElement(context: Context, element: Element): Element {
  const renamed = renameGroupWord(context, element)
  return mergeAlternatives(context, { ...renamed, alternativas: renamed.alternativas.map((other) => renameGroupWord(context, other)) })
}

// Sin cantidad o sin kcal («Infusión»): puede acompañar a cualquiera de las opciones sin cambiar lo que se come.
function hasNoKcal(context: Context, element: Element): boolean {
  const name = element.alimento
  if (!name || element.alternativas.length > 0) return false
  if (element.cantidad === null) return true
  const known =
    context.catalog.foods.find((food) => sameFood(food.name, name))?.kcal ??
    context.file.alimentos_nuevos.find((food) => sameFood(food.nombre, name))?.kcal
  return known === 0
}

type FreeChoice = { group: GenericGroup; main: Element; rest: Element[] }

// Una opción que solo es «una cosa de un grupo» (más acompañantes sin kcal); null = es otra cosa.
function asFreeChoice(context: Context, option: Option): FreeChoice | null {
  const isMember = (element: Element) =>
    Boolean(element.alimento) && element.alternativas.length === 0 && availableGroup(context, element.alimento as string) !== null
  const members = option.elementos.filter(isMember)
  if (members.length !== 1) return null
  const rest = option.elementos.filter((element) => element !== members[0])
  if (!rest.every((element) => hasNoKcal(context, element))) return null
  return { group: availableGroup(context, members[0].alimento as string) as GenericGroup, main: members[0], rest }
}

const companions = (choice: FreeChoice) =>
  choice.rest
    .map((element) => `${foodKey(element.alimento ?? '')}|${element.cantidad}|${element.unidad ?? ''}`)
    .sort()
    .join('+')

// Un bloque cuyas opciones son todas «una cosa del mismo grupo» (manzana, pera, kiwi…) queda en una sola.
function mergeOptions(context: Context, options: Option[]): Option[] {
  if (options.length < 2) return options
  const choices = options.map((option) => asFreeChoice(context, option))
  const [first] = choices
  if (!first) return options
  const alike = choices.every((choice) => choice && choice.group === first.group && companions(choice) === companions(first))
  if (!alike) return options
  // Con un solo alimento repetido («1 plátano» o «2 plátanos») la dieta lo está nombrando.
  const names = new Set(choices.map((choice) => foodKey(choice?.main.alimento ?? '')))
  const generic = genericFor(first.group, context.catalog.foods) as Food
  if (names.size < 2 && !names.has(foodKey(generic.name))) return options
  context.changes += options.length - 1
  rememberGrouped(context, first.group, choices.map((choice) => choice?.main.alimento as string))
  const main = toGeneric(context, { ...first.main, alimento: first.main.alimento as string }, first.group)
  return [
    {
      nombre: [generic.name, ...first.rest.map((element) => element.alimento)].join(' + '),
      texto: options[0].texto,
      elementos: options[0].elementos.map((element) => (element === first.main ? main : element)),
    },
  ]
}

// Cambia en la dieta leída lo que es elección libre de un grupo por el genérico del catálogo (si la casa lo tiene).
// Regla: si la dieta nombra un alimento se usa ese; si dice el grupo o deja elegir dentro de él, el genérico.
export function applyGenerics(file: DietFile, catalog: Catalog): { file: DietFile; changes: number; grouped: GroupedFoods[] } {
  const context: Context = { file, catalog, missingUnits: new Map(), changes: 0, grouped: new Map() }
  const comidas = file.comidas.map((slot) => {
    const prepared = slot.opciones.map((option) => ({
      ...option,
      elementos: option.elementos.map((element) => prepareElement(context, element)),
    }))
    return { ...slot, opciones: mergeOptions(context, prepared) }
  })
  const platos_nuevos = file.platos_nuevos.map((dish) => ({
    ...dish,
    ingredientes: dish.ingredientes.map((ingredient) => renameGroupWord(context, ingredient)),
  }))
  const added = [...context.missingUnits].map(([group, food]) => ({
    alimento: food.name,
    nombre: GENERIC_UNITS[group].name,
    gramos: GENERIC_UNITS[group].grams,
  }))
  return {
    file: { ...file, comidas, platos_nuevos, unidades_nuevas: [...file.unidades_nuevas, ...added] },
    changes: context.changes,
    grouped: [...context.grouped].map(([generic, names]) => ({ generic, from: [...names.values()] })),
  }
}

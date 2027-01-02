import { catalogErrorMessage } from '@/lib/catalogErrors'
import { MEAL_LABEL, type MealType } from '@/lib/dietLabels'
import { LIGHT_MEALS } from '@/lib/dietOptions'
import type { Food } from '@/lib/foods'
import { ownNameKey, ownOptionDraft, requiresMains, validateOwnOption, type OwnItemDraft, type OwnOption, type OwnOptionDraft } from '@/lib/ownOption'
import type { Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { diff, loadState } from './catalogState'
import { done, fail, loadCatalog, unitIdOf, type LoadCatalog, type Outcome } from './catalogWrite'
import { resyncPlan, RESYNC_NOTE, type Resync } from './planResync'
import { pick } from './shoppingWrite'

// Issue 474: consultar, editar y borrar una opción propia de la casa, con las reglas de `crear_opcion_propia` y del
// formulario. La comida no cambia.

const mealName = (meal: MealType) => MEAL_LABEL[meal]
const ROLE_NAMES = { main_protein: 'proteina_principal', main_carb: 'hidrato_principal' } as const

export function ownOptionOut(option: OwnOption) {
  return {
    nombre: option.name,
    comida: mealName(option.meal),
    descripcion: option.description || null,
    ...(option.meal === 'dinner' ? { sirve_cena_ligera: option.lightDinner ?? false } : {}),
    elementos: option.items.map((item) =>
      item.dishId
        ? { plato: item.name }
        : {
            alimento: item.name,
            cantidad: item.amount,
            unidad: item.unitName,
            ...(item.mainRole ? { papel: ROLE_NAMES[item.mainRole] } : {}),
          },
    ),
  }
}

export type OwnOptionState = {
  name: string
  version: string
  key: string
  lose: { diets: string[]; future_choices: number }
  blockers: { only_option_in: string[] }
}

export function ownDeletionOut({ lose, blockers, key }: OwnOptionState) {
  const lost = [
    lose.diets.length > 0 ? `Deja de salir en: ${lose.diets.join(', ')}` : null,
    lose.future_choices > 0 ? `${lose.future_choices} elecciones de días futuros que la usan` : null,
  ].filter((line) => line !== null)
  const blocking =
    blockers.only_option_in.length > 0
      ? [`Es la única opción de alguna comida en: ${blockers.only_option_in.join(', ')}`]
      : []
  return { se_pierde: lost, bloqueado_por: blocking, clave: key }
}

export type OwnOptionDeps = {
  load?: LoadCatalog
  loadState?: (owner: Owner, optionId: string) => Promise<OwnOptionState>
  resync?: Resync
}

const stateOf = (owner: Owner, optionId: string) => loadState<OwnOptionState>('mcp_own_option_state', owner, { oid: optionId })

// La opción que se nombra. Con el mismo nombre en varias comidas, hay que decir cuál.
function findOption(options: OwnOption[], name: string, meal: MealType | undefined): OwnOption | string {
  const candidates = meal ? options.filter((option) => option.meal === meal) : options
  const same = candidates.filter((option) => ownNameKey(option.name) === ownNameKey(name))
  if (same.length === 1) return same[0]
  if (same.length > 1) {
    return `Hay una «${same[0].name}» en varias comidas (${same.map((option) => mealName(option.meal)).join(', ')}): di de cuál.`
  }
  return pick(candidates, name, meal ? `entre las opciones propias de ${mealName(meal)}` : 'entre las opciones propias')
}

export async function readOwnOptionTool(owner: Owner, input: { opcion: string; comida?: MealType }, deps: OwnOptionDeps = {}) {
  const { ownOptions } = await (deps.load ?? loadCatalog)(owner.householdId)
  const option = findOption(ownOptions, input.opcion, input.comida)
  if (typeof option === 'string') return { motivo: option }
  const state = await (deps.loadState ?? stateOf)(owner, option.id)
  return { opcion_propia: ownOptionOut(option), si_se_borra: ownDeletionOut(state) }
}

export type ElementRef = { plato: string } | { alimento: string }
export type NewElement = { plato: string } | { alimento: string; cantidad: number; unidad?: string }
export type ElementChange = { alimento: string; cantidad?: number; unidad?: string; quitar?: Array<'cantidad' | 'unidad'> }

export type EditOwnOptionInput = {
  opcion: string
  comida?: MealType
  nombre_nuevo?: string
  descripcion?: string
  quitar_descripcion?: boolean
  sirve_cena_ligera?: boolean
  elementos_anadir?: NewElement[]
  elementos_cambiar?: ElementChange[]
  elementos_quitar?: ElementRef[]
}

type Row = OwnItemDraft & { label: string }

// La fila que se nombra, por su plato o su alimento.
function rowIndex(rows: Row[], ref: ElementRef): number | string {
  const kind = 'plato' in ref ? 'dish' : 'food'
  const name = 'plato' in ref ? ref.plato : ref.alimento
  const found = pick(
    rows.filter((row) => row.target.startsWith(`${kind}:`)).map((row) => ({ name: row.label, row })),
    name,
    'entre los elementos de la opción',
  )
  return typeof found === 'string' ? found : rows.indexOf(found.row)
}

// El borrador del formulario con solo lo recibido aplicado, sin cambiar el orden del resto.
function applyChanges(
  option: OwnOption,
  catalog: { foods: Food[]; dishes: Array<{ id: string; name: string }> },
  input: EditOwnOptionInput,
): OwnOptionDraft | string {
  let next = 0
  const draft = ownOptionDraft(option, () => `k-${next++}`)
  let rows: Row[] = draft.items.map((item, index) => ({ ...item, label: option.items[index].name }))
  if (input.nombre_nuevo !== undefined) draft.name = input.nombre_nuevo
  if (input.sirve_cena_ligera !== undefined) {
    if (option.meal !== 'dinner') return '«Sirve como cena ligera» solo va en opciones de cena.'
    draft.lightDinner = input.sirve_cena_ligera
  }

  for (const ref of input.elementos_quitar ?? []) {
    const index = rowIndex(rows, ref)
    if (typeof index === 'string') return index
    rows.splice(index, 1)
  }
  for (const change of input.elementos_cambiar ?? []) {
    const index = rowIndex(rows, { alimento: change.alimento })
    if (typeof index === 'string') return index
    const row = rows[index]
    const food = catalog.foods.find((candidate) => `food:${candidate.id}` === row.target)
    if (!food) return `«${change.alimento}» ya no está en el catálogo.`
    if (row.role) return `«${food.name}» es principal: su cantidad la calcula la app.`
    const quitar = new Set(change.quitar ?? [])
    if ((change.cantidad !== undefined && quitar.has('cantidad')) || (change.unidad !== undefined && quitar.has('unidad'))) {
      return `«${food.name}»: el mismo campo va con valor y en «quitar» a la vez. Elige una cosa.`
    }
    let { amount, unitId } = row
    if (change.unidad !== undefined) {
      const unit = unitIdOf(food, change.unidad)
      if ('error' in unit) return unit.error
      // La cantidad no vale igual en otra unidad: hay que decirla.
      if (unit.id !== unitId && change.cantidad === undefined) return `Di la cantidad de «${food.name}» en ${change.unidad}.`
      unitId = unit.id
    }
    if (quitar.has('unidad')) {
      if (change.cantidad === undefined && !quitar.has('cantidad')) return `Di la cantidad de «${food.name}» en gramos.`
      unitId = ''
    }
    if (change.cantidad !== undefined) amount = String(change.cantidad)
    if (quitar.has('cantidad')) {
      amount = ''
      unitId = ''
    }
    rows = rows.map((item, position) => (position === index ? { ...item, amount, unitId } : item))
  }
  for (const element of input.elementos_anadir ?? []) {
    let target: Row['target']
    let label: string
    let amount = ''
    let unitId = ''
    if ('plato' in element) {
      const dish = pick(catalog.dishes, element.plato, 'en la biblioteca de platos')
      if (typeof dish === 'string') return `${dish} Si falta, créalo antes con crear_plato, con su propia confirmación.`
      target = `dish:${dish.id}`
      label = dish.name
    } else {
      if (!LIGHT_MEALS.includes(option.meal)) {
        return 'En almuerzo y cena no se añaden alimentos sueltos: crea un plato con ese alimento (crear_plato) y pon el plato en la opción.'
      }
      const food = pick(catalog.foods.filter((item) => !item.household), element.alimento, 'en el catálogo')
      if (typeof food === 'string') return `${food} Si falta, créalo antes con crear_alimento, con su propia confirmación.`
      if (element.unidad) {
        const unit = unitIdOf(food, element.unidad)
        if ('error' in unit) return unit.error
        unitId = unit.id
      }
      target = `food:${food.id}`
      label = food.name
      amount = String(element.cantidad)
    }
    if (rows.some((row) => row.target === target)) return `«${label}» ya está en la opción.`
    rows.push({ key: `n-${next++}`, target, amount, unitId, label })
  }
  return { ...draft, items: rows.map(({ label: _label, ...item }) => item) }
}

type EditResult = { updated: boolean; changed?: boolean; duplicate?: boolean; name?: string }

const CHANGED_UNDERNEATH = 'La opción ha cambiado mientras la leía: no he tocado nada. Vuelve a consultarla y propón el cambio de nuevo.'

export async function editOwnOptionTool(owner: Owner, input: EditOwnOptionInput, now: Date, deps: OwnOptionDeps = {}): Promise<Outcome> {
  const load = deps.load ?? loadCatalog
  const first = await load(owner.householdId)
  const found = findOption(first.ownOptions, input.opcion, input.comida)
  if (typeof found === 'string') return fail(found)
  // La versión, antes de leer la opción con la que se trabaja.
  const state = await (deps.loadState ?? stateOf)(owner, found.id)
  const catalog = await load(owner.householdId)
  const option = catalog.ownOptions.find((candidate) => candidate.id === found.id)
  if (!option) return fail('Esa opción ya no existe.')
  if (input.descripcion !== undefined && input.quitar_descripcion) {
    return fail('La descripción va con valor y quitada a la vez: elige una cosa.')
  }
  const description = input.quitar_descripcion ? '' : (input.descripcion?.trim() ?? option.description ?? '')
  if (input.nombre_nuevo !== undefined) {
    const taken = catalog.ownOptions.find(
      (other) =>
        other.id !== option.id && other.meal === option.meal && ownNameKey(other.name) === ownNameKey(input.nombre_nuevo ?? ''),
    )
    if (taken) return fail(`Ya hay una opción propia «${taken.name}» para esa comida: no se cambia el nombre.`)
  }

  const draft = applyChanges(option, catalog, input)
  if (typeof draft === 'string') return fail(draft)
  const untouched = ownOptionDraft(option, (() => {
    let next = 0
    return () => `k-${next++}`
  })())
  const content = (value: OwnOptionDraft) =>
    JSON.stringify([value.name.trim(), value.lightDinner ?? false, value.items.map((item) => [item.target, item.amount, item.unitId])])
  if (content(draft) === content(untouched) && description === (option.description ?? '')) {
    return fail('No hay ningún cambio: la opción ya está así.')
  }

  // Los alimentos sueltos que ya tenía se pueden conservar en almuerzo y cena.
  const kept = new Set(draft.items.filter((item) => item.key.startsWith('k-')).map((item) => item.key))
  const validated = validateOwnOption(
    draft,
    catalog.foods,
    requiresMains(option.meal) ? { meal: option.meal, dishes: catalog.dishes, keptKeys: kept } : undefined,
  )
  if (validated.error) return fail(validated.error.message)

  const { data, error } = await writeRpc('mcp_edit_own_option', {
    person: owner.userId,
    hid: owner.householdId,
    oid: option.id,
    expected_version: state.version,
    name: validated.data.name,
    description,
    items: validated.data.items.map((item) =>
      'dishId' in item
        ? { dish_id: item.dishId }
        : { food_id: item.foodId, amount: item.amount, unit_id: item.unitId, ...(item.mainRole ? { main_role: item.mainRole } : {}) },
    ),
    light_dinner: input.sirve_cena_ligera ?? null,
    detail: { input },
  })
  if (error) {
    console.error('mcp', { tool: 'editar_opcion_propia', reason: error.message })
    return fail(catalogErrorMessage(error))
  }
  const result = data as unknown as EditResult
  if (result.changed) return fail(CHANGED_UNDERNEATH)
  if (result.duplicate) return fail(`Ya hay una opción propia «${result.name}» para esa comida: no se cambia el nombre.`)

  const synced = await (deps.resync ?? resyncPlan)(owner, now)
  // Ya está guardado: si releer falla, se responde sin el antes y después.
  const saved = await load(owner.householdId).then(
    (after) => after.ownOptions.find((item) => item.id === option.id),
    () => undefined,
  )
  return done({
    opcion: saved?.name ?? option.name,
    ...(saved ? { cambios: diff(ownOptionOut(option), ownOptionOut(saved)) } : {}),
    ...(synced ? {} : { aviso: RESYNC_NOTE }),
  })
}

type DeleteResult = { deleted: boolean; blocked?: boolean; state?: OwnOptionState }

export async function deleteOwnOptionTool(
  owner: Owner,
  input: { opcion: string; comida?: MealType; clave: string },
  now: Date,
  deps: OwnOptionDeps = {},
): Promise<Outcome> {
  const { ownOptions } = await (deps.load ?? loadCatalog)(owner.householdId)
  const option = findOption(ownOptions, input.opcion, input.comida)
  if (typeof option === 'string') return fail(option)
  const { data, error } = await writeRpc('mcp_delete_own_option', {
    person: owner.userId,
    hid: owner.householdId,
    oid: option.id,
    state_key: input.clave,
  })
  if (error) {
    console.error('mcp', { tool: 'borrar_opcion_propia', reason: error.message })
    return fail(catalogErrorMessage(error, 'No se ha podido borrar.'))
  }
  const result = data as unknown as DeleteResult
  if (!result.deleted) {
    return fail(
      result.blocked
        ? `No se puede borrar «${option.name}»: es la única opción de alguna comida. Hay que añadir otra antes.`
        : 'Lo que se perdería ha cambiado desde que se enseñó: no he borrado nada. Vuelve a proponerlo con esto.',
      { opcion: option.name, si_se_borra: ownDeletionOut(result.state as OwnOptionState) },
    )
  }
  const synced = await (deps.resync ?? resyncPlan)(owner, now)
  return done({ borrada: option.name, ...(synced ? {} : { aviso: RESYNC_NOTE }) })
}

import { addDays, todayISO } from '@/lib/dates'
import { MEAL_LABEL, mealWithArticle, type MealType } from '@/lib/dietLabels'
import type { MenuEntry } from '@/lib/dayMenu'
import { buildDayView, eatingAtHome, isNoPlanDay, type DayPerson, type DayView } from '@/lib/dayView'
import { freeMarkOf, freeMealMacros } from '@/lib/freeMeal'
import { addedStockLines, leavesStock, potChanged } from '@/lib/mealAdded'
import { confirmationConsumption } from '@/lib/mealConfirm'
import { consumptionProposal, withoutByEye } from '@/lib/mealConsumption'
import { buildMealDetail } from '@/lib/mealDetail'
import { shakeGramsIn, shakeTakenElsewhere } from '@/lib/mealAdditionsView'
import { plannedMealMacros } from '@/lib/mealIntake'
import type { AwaySize, ConsumptionLine, MealConfirmation } from '@/lib/mealLogs'
import { otherConsumption, otherIntake } from '@/lib/mealOther'
import { needsConfirmation, CONFIRM_MAX_DAYS_BACK } from '@/lib/pendingMeals'
import { fetchBatchPlan } from '@/lib/plan'
import { availableByFood, preparedByDish } from '@/lib/stockView'
import { fetchDayData, type DayData } from '@/lib/today'
import type { Result } from '@/lib/result'
import { dataOf, macrosOut, round, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { adjustMeal, adjustPot, freshKeysOf, type Adjusted, type Adjustment } from './mealAdjust'
import { otherItems, type OtherInput } from './mealOtherInput'

// Confirmar una comida del plan por el MCP (fase 26 A6 e issues 69 y 477), igual que en la app. Las cuentas salen de
// src/lib (consumptionProposal + confirmationConsumption, mealOther, freeMeal) y las RPC `mcp_*` las aplican con las
// de la app, así que stock, olla/tanda y faltas siguen sus reglas. `planMeal` calcula sin escribir: es lo que enseña
// `previsualizar_comida` y lo que guardan confirmar y corregir, así que las cifras son las mismas.
// Si ya está confirmada no se pisa con confirmar_comida: para eso está corregir_comida (RPC mcp_replace_meal sobre
// replace_meal_confirmation, que deshace y reconfirma todo o nada devolviendo el stock).

export type ConfirmEstado = 'comida' | 'saltada' | 'fuera' | 'otra_cosa' | 'libre'
export type FreeSizeName = 'ligera' | 'normal' | 'copiosa'
export type ConfirmPersonInput = {
  quien: 'yo' | 'otra'
  kcal?: number
  proteina_g?: number
  hidratos_g?: number
  grasa_g?: number
  // Solo «otra_cosa».
  comido?: OtherInput[]
  // Solo «libre».
  tamano?: FreeSizeName
}
export type ConfirmMealInput = {
  comida: MealType
  fecha?: string
  estado: ConfirmEstado
  texto?: string
  personas: ConfirmPersonInput[]
  // Solo en «comida»: otras cantidades o alimentos que los del plan.
  ajustes?: Adjustment[]
}

export type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
export type Deps = {
  loadDay: (householdId: string, date: string) => Promise<Result<DayData>>
  loadBatch: typeof fetchBatchPlan
}
export const REAL_DEPS: Deps = { loadDay: fetchDayData, loadBatch: fetchBatchPlan }

export const REASONS: Record<string, string> = {
  future: 'Esa fecha aún no ha llegado: no se confirman comidas futuras.',
  too_old: `Esa comida ya pasó el plazo de confirmación de la app (${CONFIRM_MAX_DAYS_BACK} días hacia atrás).`,
  already_confirmed: 'Esa comida ya está confirmada para esa persona; no la piso con confirmar. Para cambiarla usa corregir_comida.',
  not_confirmed: 'Esa comida no estaba confirmada para esa persona: no hay nada que corregir. Para registrarla usa confirmar_comida.',
  confirmation_changed: 'Lo que salió del stock ya se tocó a mano y no se puede deshacer solo: corrígela desde la app.',
  invalid_confirmation: 'Esa confirmación no encaja. Revisa la comida, la fecha y los macros e inténtalo de nuevo.',
  not_member: 'La persona del token no es de esta casa.',
  no_other_person: 'No hay exactamente otra persona en la casa a la que confirmársela.',
  not_found: 'Esa comida no está en el plan de ese día.',
}

const ESTADO_TEXT: Record<ConfirmEstado, string> = {
  comida: 'comido según el plan',
  saltada: 'saltada',
  fuera: 'fuera de casa',
  otra_cosa: 'comió otra cosa en casa',
  libre: 'comida libre',
}

const FREE_SIZE: Record<FreeSizeName, AwaySize> = { ligera: 'light', normal: 'normal', copiosa: 'heavy' }
export const whoText = (quien: 'yo' | 'otra') => (quien === 'yo' ? 'yo' : 'otra persona')

const fail = (motivo: string): Outcome => ({ hecho: false, motivo })

type Who = { input: ConfirmPersonInput; person: DayPerson }
type Payload = {
  people: Array<Record<string, unknown>>
  lines: ConsumptionLine[]
  cooked: { dish_id: string; servings: number; location: string } | null
}
export type Plan = Payload & {
  fecha: string
  view: DayView
  mode: 'confirmar' | 'corregir'
  // Lo libre «normal» no se guarda: a estas personas se les quita la marca.
  undo: Array<'yo' | 'otra'>
  misMacros: ReturnType<typeof macrosOut>
}

const hasMacros = (person: ConfirmPersonInput) =>
  person.kcal !== undefined || person.proteina_g !== undefined || person.hidratos_g !== undefined || person.grasa_g !== undefined
const allMacros = (person: ConfirmPersonInput) =>
  person.kcal !== undefined && person.proteina_g !== undefined && person.hidratos_g !== undefined && person.grasa_g !== undefined

// Lo que no cuadra de la petición, sin leer nada.
function invalidInput(input: ConfirmMealInput): string | null {
  const quienes = input.personas.map((person) => person.quien)
  if (new Set(quienes).size !== quienes.length) return 'Cada persona puede ir una sola vez: «yo» y, si se pide, «otra».'
  const estimated = input.estado === 'fuera' || (input.estado === 'libre' && input.texto !== undefined)
  if (!estimated && (input.personas.some(hasMacros) || input.texto !== undefined)) {
    return 'Los macros y el texto solo van cuando la comida fue fuera de casa o en una comida libre estimada; en «comida» salen del plan y en «saltada» no hay.'
  }
  const ajustes = input.ajustes ?? []
  if (ajustes.length > 0 && (input.estado !== 'comida' || ajustes.some((item) => item.quien !== 'olla' && !quienes.includes(item.quien)))) {
    return 'Los ajustes de gramos solo van en «comida» y para quienes se confirman (o la olla).'
  }
  if (input.estado !== 'otra_cosa' && input.personas.some((person) => person.comido !== undefined)) {
    return '«comido» solo va con el estado «otra_cosa».'
  }
  if (input.estado !== 'libre' && input.personas.some((person) => person.tamano !== undefined)) {
    return '«tamano» solo va con el estado «libre».'
  }
  if (input.estado === 'otra_cosa' && input.personas.some((person) => !person.comido?.length)) {
    return 'Para «otra_cosa» hace falta «comido» en cada persona.'
  }
  if (estimated) {
    if (!input.texto?.trim()) return 'Para estimar hace falta el texto de lo que se comió.'
    if (!input.personas.every(allMacros)) return 'Para estimar hacen falta los macros de cada persona.'
  }
  if (input.estado === 'libre' && input.personas.some((person) => (person.tamano === undefined) === (input.texto === undefined))) {
    return 'En una comida libre va o el tamaño de cada persona o el texto con sus macros.'
  }
  return null
}

const agentLog = (input: ConfirmPersonInput, texto: string) => ({
  quien: input.quien,
  texto: texto.trim(),
  kcal: input.kcal,
  protein: input.proteina_g,
  carbs: input.hidratos_g,
  fat: input.grasa_g,
})

const givenMacros = (input: ConfirmPersonInput) => ({
  kcal: input.kcal!,
  proteina_g: input.proteina_g!,
  hidratos_g: input.hidratos_g!,
  grasa_g: input.grasa_g!,
})

// Lo registrado de verdad de esa comida (sin lo derivado de un «fuera» del plan).
export const loggedIn = (confirmations: MealConfirmation[], date: string, meal: MealType) =>
  new Set(
    confirmations
      .filter((item) => item.date === date && item.meal === meal)
      .flatMap((item) => item.logs.filter((log) => !log.auto).map((log) => log.userId)),
  )

// `now` es la hora de Madrid (madridNow): sin fecha, hoy. `mode` 'auto' (previsualizar) corrige si ya había registro.
export async function planMeal(
  owner: Owner,
  input: ConfirmMealInput,
  now: Date,
  deps: Deps,
  mode: 'confirmar' | 'corregir' | 'auto',
): Promise<Plan | string> {
  const fecha = input.fecha ?? todayISO(now)
  const meal = input.comida
  const label = mealWithArticle(meal)
  if (fecha > todayISO(now)) return REASONS.future
  if (fecha < addDays(todayISO(now), -CONFIRM_MAX_DAYS_BACK)) return REASONS.too_old
  const invalid = invalidInput(input)
  if (invalid) return invalid

  const view: DayView = buildDayView(dataOf(await deps.loadDay(owner.householdId, fecha)), fecha)
  const entry = view.menu.find((item) => item.meal === meal)
  if (!entry || (!needsConfirmation(entry) && !entry.isFree)) return `Ese día no hay ${label} en el plan.`
  if (entry.isFree !== (input.estado === 'libre')) {
    return entry.isFree
      ? `${MEAL_LABEL[meal]} es comida libre ese día: usa el estado «libre».`
      : `${MEAL_LABEL[meal]} no es comida libre ese día.`
  }

  const me = view.people.find((person) => person.member.userId === owner.userId)
  if (!me) return REASONS.not_member
  const others = view.people.filter((person) => person.member.userId !== owner.userId)
  const resolved: Who[] = []
  for (const who of input.personas) {
    const person = who.quien === 'yo' ? me : others.length === 1 ? others[0] : null
    if (!person) return REASONS.no_other_person
    resolved.push({ input: who, person })
  }

  const logged = loggedIn(view.confirmations, fecha, meal)
  const real = mode === 'auto' ? (resolved.some(({ person }) => logged.has(person.member.userId)) ? 'corregir' : 'confirmar') : mode
  if (real === 'confirmar' && resolved.some(({ person }) => logged.has(person.member.userId))) return REASONS.already_confirmed
  const free = input.estado === 'libre'
  // Corregir exige registro previo de cada persona, también el autoconfirmado por la app (autoConfirmed);
  // los derivados de ausencia (auto) no existen en la base y no se pueden corregir. Libre «normal» sin marca no cambia nada.
  if (real === 'corregir' && resolved.some(({ input: who, person }) => !logged.has(person.member.userId) && !(free && who.tamano === 'normal'))) {
    return REASONS.not_confirmed
  }

  const plan: Plan = { fecha, view, mode: real, undo: [], misMacros: null, people: [], lines: [], cooked: null }
  const mine = (quien: 'yo' | 'otra', macros: ReturnType<typeof macrosOut>) => {
    if (quien === 'yo') plan.misMacros = macros
  }

  if (input.estado === 'comida') {
    // Quien según el plan come fuera en esa comida no tiene cantidades en casa: «comida» no puede descontar su
    // parte. En un día sin plan sí: es «al final comí lo del plan» (mejora 104) y descuenta stock como en la app.
    if (resolved.some(({ person }) => person.awayMeals.includes(meal) && !isNoPlanDay(person, view.menu))) {
      return `Según el plan, ${label} es fuera de casa para esa persona: márcala «fuera» o corrige el plan en la app.`
    }
    const payload = await eatenPayload(owner, input, view, fecha, resolved, real, deps, mine)
    if (typeof payload === 'string') return payload
    return { ...plan, ...payload }
  }

  if (input.estado === 'otra_cosa') return otherPayload(plan, entry, resolved, mine)

  if (free) {
    const confirmation = view.confirmations.find((item) => item.date === fecha && item.meal === meal)
    for (const { input: who, person } of resolved) {
      if (who.tamano === 'normal') {
        const mark = freeMarkOf(confirmation, person.member.userId)
        if (mark.kind !== 'derived') plan.undo.push(who.quien)
        mine(who.quien, macrosOut(freeMealMacros(person, meal, view.menu, 'normal')))
      } else if (who.tamano) {
        const macros = freeMealMacros(person, meal, view.menu, FREE_SIZE[who.tamano])
        mine(who.quien, macrosOut(macros))
        plan.people.push({
          quien: who.quien,
          away_size: FREE_SIZE[who.tamano],
          ...(macros ? { kcal: macros.kcal, protein: macros.protein, carbs: macros.carbs, fat: macros.fat } : {}),
        })
      } else {
        mine(who.quien, givenMacros(who))
        plan.people.push(agentLog(who, input.texto!))
      }
    }
    if (plan.undo.length > 0 && plan.people.length > 0) {
      return 'Volver a «normal» a una persona y marcar a otra son dos cosas distintas: hazlo en dos llamadas.'
    }
    return plan
  }

  for (const { input: who } of resolved) {
    if (input.estado === 'fuera') {
      mine(who.quien, givenMacros(who))
      plan.people.push(agentLog(who, input.texto!))
    } else {
      plan.people.push({ quien: who.quien })
    }
  }
  return plan
}

// «Comió otra cosa en casa»: lo que la app apunta en «Otra cosa», con sus macros y lo que sale del stock.
function otherPayload(
  plan: Plan,
  entry: MenuEntry,
  resolved: Who[],
  mine: (quien: 'yo' | 'otra', macros: ReturnType<typeof macrosOut>) => void,
): Plan | string {
  const { view } = plan
  for (const { input: who, person } of resolved) {
    const items = otherItems(view, person, entry, who.comido ?? [])
    if (typeof items === 'string') return items
    const macros = otherIntake(items, view, person, entry)
    mine(who.quien, macrosOut(macros))
    plan.lines.push(
      ...otherConsumption([items])
        .map((line): ConsumptionLine => ({ ...line, userId: person.member.userId }))
        .filter((line) => leavesStock(line, view.catalog)),
    )
    plan.people.push({
      quien: who.quien,
      kcal: macros.kcal,
      protein: macros.protein,
      carbs: macros.carbs,
      fat: macros.fat,
      detail: buildMealDetail({ mains: new Map(), lines: new Map(), other: items }),
    })
  }
  plan.lines = withoutByEye(plan.lines, view.catalog)
  return plan
}

// «Comida»: lo del plan, con los ajustes que se pidan.
async function eatenPayload(
  owner: Owner,
  input: ConfirmMealInput,
  view: DayView,
  fecha: string,
  resolved: Who[],
  mode: 'confirmar' | 'corregir',
  deps: Deps,
  mine: (quien: 'yo' | 'otra', macros: ReturnType<typeof macrosOut>) => void,
): Promise<Payload | string> {
  const meal = input.comida
  const ajustes = input.ajustes ?? []
  const eaters = resolved.map(({ person }) => person.member.userId)
  // Al corregir, lo que había de esas personas se deshace antes: no cuenta como olla ya empezada.
  const started = view.confirmations
    .filter((item) => item.date === fecha && item.meal === meal)
    .some((item) => item.logs.some((log) => log.fromPot && !(mode === 'corregir' && eaters.includes(log.userId))))
  const known = view.batches.find((batch) => batch.meals.some((item) => item.date === fecha && item.meal === meal)) ?? null
  let batch = null
  if (known) {
    const batchPlan = dataOf(await deps.loadBatch(owner.householdId, known.id))
    batch = { id: known.id, dishId: known.dishId, cookOn: known.cookOn, ...batchPlan }
  }
  const changesOf = (quien: 'yo' | 'otra') => ajustes.filter((item) => item.quien === quien)
  const fresh = new Set(
    resolved.flatMap(({ input: who, person }) =>
      freshKeysOf({ person, atHome: eatingAtHome(view, person, meal), meal, catalog: view.catalog, changes: changesOf(who.quien) }),
    ),
  )
  const proposal = consumptionProposal({ meal, view, eaters, stock: view.stock, batch, date: fecha, started, fresh })
  // Como el formulario sin tocar nada: todas las líneas propuestas, salvo el batido ya tomado en otra comida.
  const spareOwners = new Set(
    view.people
      .filter((person) => shakeTakenElsewhere(person, view.confirmations, fecha, meal))
      .map((person) => person.member.userId),
  )
  const planned = proposal.lines.filter(
    (line) => !(line.role === 'shake' && line.owner !== null && spareOwners.has(line.owner)),
  )
  const adjusted = new Map<string, Adjusted>()
  for (const { input: who, person } of resolved) {
    const changes = changesOf(who.quien)
    if (changes.length === 0) continue
    const atHome = eatingAtHome(view, person, meal)
    const result = adjustMeal({ person, atHome, meal, proposed: planned, catalog: view.catalog, changes })
    if (typeof result === 'string') return result
    if (result.changed) adjusted.set(person.member.userId, result)
  }
  const pot = adjustPot(planned, ajustes.filter((item) => item.quien === 'olla'))
  if (typeof pot === 'string') return pot
  const values = new Map([...adjusted.values()].flatMap((item) => [...item.values]).concat([...pot]))
  const consumption = confirmationConsumption({
    proposal,
    plan: planned.map((line) => ({ line, value: values.get(line.key) ?? line.quantity })),
    others: addedStockLines([...adjusted.values()].flatMap((item) => item.added), view.catalog),
    catalog: view.catalog,
    place: proposal.batch?.suggested ?? 'fridge',
    started,
  })
  const potWasChanged = potChanged(
    planned.filter((line) => line.role !== 'main').map((line) => ({ owner: line.owner, value: values.get(line.key) ?? line.quantity, base: line.quantity })),
  )
  const people = resolved.map(({ input: who, person }) => {
    const userId = person.member.userId
    const atHome = eatingAtHome(view, person, meal)
    const changed = adjusted.get(userId)
    const macros = changed?.macros ?? plannedMealMacros(atHome, meal, person.menu)
    mine(who.quien, macrosOut(macros))
    // El batido se guarda en el detalle como en el formulario, para que conste tomado y no se proponga otra vez.
    const detailLines = new Map(
      planned
        .filter((line) => line.role === 'shake' && line.owner === userId)
        .map((line): [string, number] => [line.key, line.quantity]),
    )
    const spare = spareOwners.has(userId) ? shakeGramsIn(atHome, meal) : null
    if (spare) detailLines.set(`shake:${spare.foodId}:${userId}`, 0)
    for (const [key, quantity] of changed?.lines ?? []) detailLines.set(key, quantity)
    const fromPot = consumption.fromPot.has(userId)
    if (fromPot) for (const [key, quantity] of pot) detailLines.set(key, quantity)
    const mains = changed?.mains ?? new Map<string, number>()
    const added = changed?.added ?? []
    return {
      quien: who.quien,
      ...(changed || (potWasChanged && proposal.sharers.includes(userId)) ? { adjusted: true } : {}),
      from_pot: fromPot,
      ...(macros ? { kcal: macros.kcal, protein: macros.protein, carbs: macros.carbs, fat: macros.fat } : {}),
      ...(detailLines.size > 0 || mains.size > 0 || added.length > 0
        ? { detail: buildMealDetail({ mains, lines: detailLines, other: [], added }) }
        : {}),
    }
  })
  return {
    people,
    lines: consumption.lines,
    cooked: consumption.cooked
      ? { dish_id: consumption.cooked.dishId, servings: consumption.cooked.servings, location: consumption.cooked.location }
      : null,
  }
}

const linePayload = (line: ConsumptionLine) => ({
  ...('foodId' in line ? { food_id: line.foodId } : { dish_id: line.dishId }),
  quantity: line.quantity,
  ...(line.userId ? { user_id: line.userId } : {}),
})

const nameOf = (view: DayView, foodId: unknown, dishId: unknown) =>
  (typeof foodId === 'string' && view.catalog.foods.get(foodId)?.name) ||
  (typeof dishId === 'string' && view.catalog.dishes.get(dishId)?.name) ||
  null

// Lo que saldría del stock, sumado por alimento o plato (sin decir de quién), y lo que no hay en casa.
export function stockPreview(plan: Plan) {
  const totals = new Map<string, { foodId?: string; dishId?: string; quantity: number }>()
  for (const line of plan.lines) {
    const id = 'foodId' in line ? line.foodId : line.dishId
    const total = totals.get(id) ?? { ...('foodId' in line ? { foodId: line.foodId } : { dishId: line.dishId }), quantity: 0 }
    total.quantity += line.quantity
    totals.set(id, total)
  }
  const foods = availableByFood(plan.view.stock)
  const dishes = preparedByDish(plan.view.stock)
  const out: Array<Record<string, unknown>> = []
  const missing: Array<Record<string, unknown>> = []
  for (const { foodId, dishId, quantity } of totals.values()) {
    const name = nameOf(plan.view, foodId, dishId)
    if (!name) continue
    const unit = foodId ? 'gramos' : 'raciones'
    out.push({ alimento: name, [unit]: round(quantity, 2) })
    const cooked = dishId && plan.cooked?.dish_id === dishId ? plan.cooked.servings : 0
    const available = foodId ? (foods.get(foodId) ?? 0) : (dishes.get(dishId!) ?? 0) + cooked
    if (quantity - available > 0.005) missing.push({ alimento: name, [unit]: round(quantity - available, 2) })
  }
  return { out, missing }
}

export function confirmMealWrite(owner: Owner, input: ConfirmMealInput, now: Date, deps: Deps = REAL_DEPS) {
  return mealWrite(owner, input, now, deps, 'confirmar')
}

export function replaceMealWrite(owner: Owner, input: ConfirmMealInput, now: Date, deps: Deps = REAL_DEPS) {
  return mealWrite(owner, input, now, deps, 'corregir')
}

async function mealWrite(
  owner: Owner,
  input: ConfirmMealInput,
  now: Date,
  deps: Deps,
  mode: 'confirmar' | 'corregir',
): Promise<Outcome> {
  const plan = await planMeal(owner, input, now, deps, mode)
  if (typeof plan === 'string') return fail(plan)
  const { fecha, view } = plan
  const meal = input.comida
  const detail: Record<string, unknown> = {
    comida: MEAL_LABEL[meal],
    fecha,
    estado: ESTADO_TEXT[input.estado],
    // Solo a quién se confirmó, sin macros de la otra persona en la respuesta.
    personas: input.personas.map((person) => whoText(person.quien)),
    ...(plan.misMacros ? { mis_macros: plan.misMacros } : {}),
  }
  const tool = mode === 'confirmar' ? 'confirmar_comida' : 'corregir_comida'

  // Comida libre «normal»: no se guarda, se quita la marca (como en la app).
  if (input.estado === 'libre' && plan.people.length === 0) {
    if (plan.undo.length === 0) return { hecho: true, detalle: { ...detail, nota: 'Ya contaba como normal: no había marca que quitar.' } }
    const { error } = await writeRpc('mcp_undo_meal', {
      person: owner.userId,
      hid: owner.householdId,
      on_date: fecha,
      which_meal: meal,
      people: plan.undo,
    })
    return error ? rpcFailure(tool, mode, error.message) : { hecho: true, detalle: detail }
  }

  const { data, error } = await writeRpc(mode === 'confirmar' ? 'mcp_confirm_meal' : 'mcp_replace_meal', {
    person: owner.userId,
    hid: owner.householdId,
    on_date: fecha,
    which_meal: meal,
    estado: input.estado,
    people: plan.people,
    lines: plan.lines.map(linePayload),
    cooked: plan.cooked,
  })
  if (error) return rpcFailure(tool, mode, error.message)
  const saved = (data ?? {}) as { faltas?: unknown }
  const faltas = Array.isArray(saved.faltas) ? saved.faltas : []
  const faltaban = faltas.flatMap((gap) => {
    const item = gap as { food_id?: unknown; dish_id?: unknown; quantity?: unknown }
    const name = nameOf(view, item.food_id, item.dish_id)
    return name ? [{ alimento: name, cantidad: Number(item.quantity) }] : []
  })
  return { hecho: true, detalle: { ...detail, ...(faltaban.length > 0 ? { faltaban_en_casa: faltaban } : {}) } }
}

export function rpcFailure(tool: string, mode: 'confirmar' | 'corregir' | 'deshacer', message: string): Outcome {
  console.error('mcp', { tool, reason: message })
  const known = Object.keys(REASONS).find((key) => message.includes(key))
  if (mode !== 'confirmar' && known === 'not_found') return fail(REASONS.not_confirmed)
  return fail(known ? REASONS[known] : 'No se ha podido guardar.')
}

// Lo mismo que confirmar o corregir, sin escribir: las cifras que se proponen antes del sí.
export async function previewMeal(owner: Owner, input: ConfirmMealInput, now: Date, deps: Deps = REAL_DEPS): Promise<Outcome> {
  const plan = await planMeal(owner, input, now, deps, 'auto')
  if (typeof plan === 'string') return fail(plan)
  const { out, missing } = stockPreview(plan)
  const cooked = plan.cooked && nameOf(plan.view, null, plan.cooked.dish_id)
  return {
    hecho: false,
    detalle: {
      previsualizacion: true,
      comida: MEAL_LABEL[input.comida],
      fecha: plan.fecha,
      estado: ESTADO_TEXT[input.estado],
      personas: input.personas.map((person) => whoText(person.quien)),
      ...(plan.misMacros ? { mis_macros: plan.misMacros } : {}),
      saldria_del_stock: out,
      ...(missing.length > 0 ? { faltaria_en_casa: missing } : {}),
      ...(cooked ? { se_cocina: { plato: cooked, raciones_que_quedan: plan.cooked!.servings } } : {}),
      ...(plan.mode === 'corregir'
        ? { nota: 'Ya está confirmada: para guardarlo usa corregir_comida, que devuelve antes al stock lo que salió (por eso las faltas pueden salir de más).' }
        : {}),
    },
  }
}

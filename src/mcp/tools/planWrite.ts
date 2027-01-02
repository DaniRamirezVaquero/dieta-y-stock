import type { DietSlot } from '@/lib/diets'
import { findOwnRow } from '@/lib/dietOptions'
import { bringDays } from '@/lib/bringMeal'
import { chosenOption } from '@/lib/dayMenu'
import { addDays, mondayOf, todayISO } from '@/lib/dates'
import { MEAL_LABEL, mealWithArticle, type MealType } from '@/lib/dietLabels'
import { buildDayView } from '@/lib/dayView'
import { mealSwitch } from '@/lib/mealSwitch'
import { resolveWeek, optionHasDish } from '@/lib/planResolve'
import { rotationOption } from '@/lib/planRotation'
import { fetchOwnOptions } from '@/lib/ownOption'
import { fetchDayData, type DayData } from '@/lib/today'
import type { Result } from '@/lib/result'
import { dataOf, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { loadCurrentShopping } from './shopping'
import { pick } from './shoppingWrite'

// Cambiar una comida del plan por otra opción de su bloque (issue 69), con las reglas de «Cambiar» en la app
// (`mealSwitch`): solo lo mío, o la de la casa (que sale de la tanda si la nueva no lleva su plato).

export const PLAN_DAYS_AHEAD = 27

type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
type LoadDay = (householdId: string, date: string) => Promise<Result<DayData>>
const fail = (motivo: string): Outcome => ({ hecho: false, motivo })

// Mi elección personal explícita ese día, si difiere de la que se pone para la casa: cambiar la de la casa no la
// toca, así que hay que avisar. Vale también si coincidía con la de la casa de antes (la fila personal sigue
// apuntando a la antigua). Sin fila personal no hay aviso: sigo a la casa. Solo cuenta si la opción está entre
// las del bloque, que es cuando `personMenu` la aplica de verdad.
function keptOwnOption(
  data: DayData,
  fecha: string,
  meal: MealType,
  userId: string,
  entry: { slot: DietSlot },
  pickedId: string,
): { id: string; name: string } | null {
  const choice = data.plan.personChoices.find(
    (item) => item.date === fecha && item.meal === meal && item.userId === userId,
  )
  if (!choice || choice.optionId === pickedId) return null
  return chosenOption(entry.slot, choice, data.dietsById.values()) ?? null
}

const REASONS: Record<string, string> = {
  already_confirmed: 'Esa comida ya está confirmada: el plan no se cambia. Si comiste otra cosa, usa corregir_comida.',
  out_of_range: 'Solo se puede cambiar el plan de hoy y de las próximas cuatro semanas.',
  invalid_choice: 'Esa opción no vale para esa comida.',
  not_member: 'La persona del token no es de esta casa.',
}

export async function changeMeal(
  owner: Owner,
  input: { comida: MealType; fecha?: string; opcion?: string; para: 'yo' | 'casa'; volver_al_turno?: boolean },
  now: Date,
  loadDay: LoadDay = fetchDayData,
): Promise<Outcome> {
  const today = todayISO(now)
  const fecha = input.fecha ?? today
  const meal = input.comida
  if (fecha < today || fecha > addDays(today, PLAN_DAYS_AHEAD)) return fail(REASONS.out_of_range)

  const data = dataOf(await loadDay(owner.householdId, fecha))
  const view = buildDayView(data, fecha)
  const entry = view.menu.find((item) => item.meal === meal)
  if (!entry || entry.shakeCreated) return fail(`Ese día no hay ${mealWithArticle(meal)} en la dieta.`)
  if (entry.isFree) return fail(`${MEAL_LABEL[meal]} es comida libre ese día: no hay opciones que cambiar.`)
  const me = view.people.find((person) => person.member.userId === owner.userId)
  if (!me) return fail(REASONS.not_member)

  // «Solo para mí» no existe en una casa de una persona: es la de la casa.
  const perPerson = input.para === 'yo' && view.people.length > 1
  const current = perPerson ? (me.planMenu.find((item) => item.meal === meal)?.option ?? entry.option) : entry.option
  // Lo traído de otro día no es una opción de esa comida (para eso está traer_comida).
  const options = entry.slot.options.filter((option) => !option.outOfSlot && (!option.archived || option.id === current?.id))
  let picked: (typeof options)[number]
  if (input.volver_al_turno) {
    // Quitar mi elección (vuelvo a la de la casa) o la de la casa (vuelve a la del turno).
    const here = (item: { date: string; meal: MealType }) => item.date === fecha && item.meal === meal
    const saved = perPerson
      ? data.plan.personChoices.find((item) => here(item) && item.userId === owner.userId)
      : data.plan.choices.find(here)
    const back = perPerson ? entry.option : rotationOption(entry.slot, entry.diet.startsOn, fecha)
    if (!saved || !back) {
      return fail(
        `No hay ninguna elección que quitar: ${mealWithArticle(meal)} ese día ya va ${perPerson ? 'con lo de la casa' : 'por el turno'}.`,
      )
    }
    picked = back
  } else {
    if (!input.opcion) return fail('Di la opción.')
    const found = pick(options, input.opcion, 'entre las opciones de esa comida')
    if (typeof found === 'string') return fail(`${found} Opciones: ${options.map((option) => option.name).join(' · ')}.`)
    picked = found
  }
  if (!input.volver_al_turno && picked.id === current?.id) {
    const kept = perPerson || view.people.length < 2 ? null : keptOwnOption(data, fecha, meal, owner.userId, entry, picked.id)
    return fail(
      `Esa ya es la opción de ${mealWithArticle(meal)} ese día.${kept ? ` Sigo teniendo elegida solo para mí «${kept.name}».` : ''}`,
    )
  }

  const logged = view.confirmations
    .filter((confirmation) => confirmation.date === fecha && confirmation.meal === meal)
    .some((confirmation) => confirmation.logs.some((log) => !log.auto && (!perPerson || log.userId === owner.userId)))
  if (logged) return fail(REASONS.already_confirmed)

  const result = mealSwitch({
    date: fecha,
    meal,
    picked,
    houseOption: entry.option ?? picked,
    defaultOption: rotationOption(entry.slot, entry.diet.startsOn, fecha),
    perPerson,
    userId: owner.userId,
    batches: view.batches,
  })
  const { error } = await writeRpc('mcp_set_plan_choice', {
    person: owner.userId,
    hid: owner.householdId,
    on_date: fecha,
    which_meal: meal,
    option_id: result.change.optionId,
    for_house: result.kind === 'house',
    leaves_batch: result.kind === 'house' && result.dropped.length > 0,
  })
  if (error) {
    console.error('mcp', { tool: 'cambiar_comida', reason: error.message })
    const known = Object.keys(REASONS).find((key) => error.message.includes(key))
    return fail(known ? REASONS[known] : 'No se ha podido guardar.')
  }
  const kept = result.kind === 'house' && view.people.length > 1
    ? keptOwnOption(data, fecha, meal, owner.userId, entry, picked.id)
    : null
  return {
    hecho: true,
    detalle: {
      comida: MEAL_LABEL[meal],
      fecha,
      // Para deshacer: volver a llamar con esta.
      antes: current?.name ?? null,
      ahora: picked.name,
      para: perPerson ? 'solo yo' : 'la casa',
      ...(kept ? { aviso: `Sigo teniendo elegida solo para mí «${kept.name}».` } : {}),
      ...(result.kind === 'house' && result.dropped.length > 0 ? { sale_de_la_tanda: true } : {}),
    },
  }
}

// ── Traer la comida de otro día (issue 453) ──────────────────────────────────────────────────────────────────────────
// Las reglas de «Traer la comida de otro día» en «Plan»: almuerzo o cena, de un día de la misma semana a otro de hoy en
// adelante. `deshacer` quita lo traído y vuelve a lo que tocaba.

export async function bringMealWrite(
  owner: Owner,
  input: { comida: MealType; fecha?: string; desde?: string; para: 'yo' | 'casa'; deshacer?: boolean },
  now: Date,
  loadDay: LoadDay = fetchDayData,
): Promise<Outcome> {
  const today = todayISO(now)
  const fecha = input.fecha ?? today
  const meal = input.comida
  const { desde } = input
  if (meal !== 'lunch' && meal !== 'dinner') return fail('Solo se traen almuerzos y cenas.')
  if (fecha < today) return fail('Solo se puede traer a hoy o a un día que aún no ha llegado.')
  if (mondayOf(fecha) !== mondayOf(today)) return fail('Solo se puede traer dentro de la semana en curso.')
  if (!input.deshacer && (!desde || desde === fecha || mondayOf(desde) !== mondayOf(fecha))) {
    return fail('Di de qué otro día de la misma semana (de lunes a domingo) se trae.')
  }

  const data = dataOf(await loadDay(owner.householdId, fecha))
  const view = buildDayView(data, fecha)
  const entry = view.menu.find((item) => item.meal === meal)
  if (!entry || entry.shakeCreated) return fail(`Ese día no hay ${mealWithArticle(meal)} en la dieta.`)
  if (entry.isFree || !entry.option) return fail(`${MEAL_LABEL[meal]} es comida libre ese día.`)
  const me = view.people.find((person) => person.member.userId === owner.userId)
  if (!me) return fail(REASONS.not_member)
  const perPerson = input.para === 'yo' && view.people.length > 1
  const current = perPerson ? (me.planMenu.find((item) => item.meal === meal)?.option ?? entry.option) : entry.option

  const logged = view.confirmations
    .filter((confirmation) => confirmation.date === fecha && confirmation.meal === meal)
    .some((confirmation) => confirmation.logs.some((log) => !log.auto && (!perPerson || log.userId === owner.userId)))
  if (logged) return fail(REASONS.already_confirmed)

  const here = (item: { date: string; meal: MealType }) => item.date === fecha && item.meal === meal
  const para = perPerson ? 'solo yo' : 'la casa'
  const write = async (args: { source_date: string | null; picked: string | null; leaves_batch: boolean }) => {
    const { error } = await writeRpc('mcp_bring_meal', {
      person: owner.userId,
      hid: owner.householdId,
      on_date: fecha,
      which_meal: meal,
      for_house: !perPerson,
      ...args,
    })
    if (!error) return null
    console.error('mcp', { tool: 'traer_comida', reason: error.message })
    const known = Object.keys(REASONS).find((key) => error.message.includes(key))
    return fail(known ? REASONS[known] : 'No se ha podido guardar.')
  }

  if (input.deshacer) {
    const saved = perPerson
      ? data.plan.personChoices.find((item) => here(item) && item.userId === owner.userId)
      : data.plan.choices.find(here)
    if (!saved?.fromDate) return fail('Esa comida no tiene nada traído de otro día.')
    const failed = await write({ source_date: null, picked: null, leaves_batch: false })
    if (failed) return failed
    return { hecho: true, detalle: { comida: MEAL_LABEL[meal], fecha, antes: current?.name ?? null, para, deshecho: true } }
  }

  // El mismo cálculo de días que la hoja de la app: la opción de la casa de cada día de la semana.
  const days = resolveWeek(mondayOf(fecha), [...data.dietsById.values()], data.plan)
  const target = days.find((day) => day.date === fecha)?.meals.find((item) => item.meal === meal)
  const source = target && bringDays(days, target, today, []).find((day) => day.date === desde)
  if (!source) return fail(`El ${desde} no hay ${mealWithArticle(meal)} en la dieta.`)
  if (source.disabled === 'free') return fail(`${MEAL_LABEL[meal]} del ${desde} es comida libre: no hay plato que traer.`)
  if (!source.option || source.option.id === current?.id) return fail(`Ese plato ya es el de ${mealWithArticle(meal)} ese día.`)

  const batch = data.plan.batches.find((item) => item.meals.some(here))
  const leaves = !perPerson && batch !== undefined && !optionHasDish(source.option, batch.dishId)
  const failed = await write({ source_date: desde!, picked: source.option.id, leaves_batch: leaves })
  if (failed) return failed
  // Sin decir qué había elegido la otra persona: sus datos no salen.
  const overrides = !perPerson && data.plan.personChoices.some((item) => here(item) && item.userId !== owner.userId)
  return {
    hecho: true,
    detalle: {
      comida: MEAL_LABEL[meal],
      fecha,
      desde,
      // Para deshacer: volver a llamar con deshacer: true.
      antes: current?.name ?? null,
      ahora: source.option.name,
      para,
      ...(leaves ? { sale_de_la_tanda: true } : {}),
      ...(overrides ? { aviso: 'La otra persona había elegido otra cosa para esa comida: también pasa a esta.' } : {}),
    },
  }
}

// ── Asignar una opción propia (issue 285) ───────────────────────────────────────────────────────────────────────────
// Mismas reglas que cambiar_comida (ventana, confirmada, «casa» solo si se dice), pero la opción tiene que ser una
// propia de la casa de esa comida. Reasignar la que ya está puesta no escribe nada (reintento tras timeout). No mueve
// stock ni descongela: macros, reservas y compra se recalculan al leer el plan y la lista, como en la app.

export type AssignDeps = {
  loadDay?: LoadDay
  loadOwnOptions?: (householdId: string) => Promise<Array<{ id: string; meal: MealType; name: string }>>
  // Alimentos ya comprados de la lista (para avisar del sobrante); si falla, se asigna igual sin aviso.
  loadBoughtFoodIds?: (owner: Owner, today: string) => Promise<Set<string>>
}

const loadBoughtFoodIds = async (owner: Owner, today: string): Promise<Set<string>> => {
  const { list } = await loadCurrentShopping(owner, today)
  return new Set(
    [...list.stores.flatMap((store) => store.rows), ...list.freshWeeks.flatMap((week) => week.rows)]
      .filter((row) => row.checked)
      .map((row) => row.foodId),
  )
}

export async function assignOwnOption(
  owner: Owner,
  input: { comida: MealType; fecha?: string; opcion: string; para: 'yo' | 'casa' },
  now: Date,
  deps: AssignDeps = {},
): Promise<Outcome> {
  const today = todayISO(now)
  const fecha = input.fecha ?? today
  const meal = input.comida
  if (fecha < today || fecha > addDays(today, PLAN_DAYS_AHEAD)) return fail(REASONS.out_of_range)

  const ownOptions = await (deps.loadOwnOptions ?? ((hid) => fetchOwnOptions(hid).then(dataOf)))(owner.householdId)
  const own = ownOptions.filter((option) => option.meal === meal)
  const pickedOwn = pick(own, input.opcion, `entre las opciones propias de ${mealWithArticle(meal)}`)
  if (typeof pickedOwn === 'string') {
    return fail(`${pickedOwn}${own.length ? ` Propias de esa comida: ${own.map((option) => option.name).join(' · ')}.` : ' Crea una antes con crear_opcion_propia.'}`)
  }

  const data = dataOf(await (deps.loadDay ?? fetchDayData)(owner.householdId, fecha))
  const view = buildDayView(data, fecha)
  const entry = view.menu.find((item) => item.meal === meal)
  if (!entry || entry.shakeCreated) return fail(`Ese día no hay ${mealWithArticle(meal)} en la dieta.`)
  if (entry.isFree) return fail(`${MEAL_LABEL[meal]} es comida libre ese día: no hay opciones que asignar.`)
  const me = view.people.find((person) => person.member.userId === owner.userId)
  if (!me) return fail(REASONS.not_member)

  // allOptions: también si la propia se desmarcó en la app, asignarla expresamente la pone ese día.
  const picked = findOwnRow(entry.slot.allOptions, pickedOwn.id)
  if (!picked) {
    return fail(
      `La opción propia «${pickedOwn.name}» no está en la dieta de ese día (puede ser de una dieta ya terminada): no se asigna nada.`,
    )
  }

  const perPerson = input.para === 'yo' && view.people.length > 1
  const current = perPerson ? (me.planMenu.find((item) => item.meal === meal)?.option ?? entry.option) : entry.option
  if (picked.id === current?.id) {
    // Ya estaba para la casa, pero mi elección personal puede ser otra: eso no es «ya estaba» para mí.
    const kept = perPerson || view.people.length < 2 ? null : keptOwnOption(data, fecha, meal, owner.userId, entry, picked.id)
    return {
      hecho: true,
      detalle: {
        comida: MEAL_LABEL[meal],
        fecha,
        ahora: picked.name,
        para: perPerson ? 'solo yo' : 'la casa',
        ya_estaba: true,
        aviso: `Ya estaba asignada: no se ha tocado nada.${kept ? ` Sigo teniendo elegida solo para mí «${kept.name}».` : ''}`,
      },
    }
  }

  const logged = view.confirmations
    .filter((confirmation) => confirmation.date === fecha && confirmation.meal === meal)
    .some((confirmation) => confirmation.logs.some((log) => !log.auto && (!perPerson || log.userId === owner.userId)))
  if (logged) return fail(REASONS.already_confirmed)

  // Lo sustituido que ya estaba comprado no se descompra: se avisa de que puede quedar sobrante.
  const foodsOf = (option: typeof picked | null | undefined): Set<string> => {
    const ids = new Set<string>()
    for (const item of option?.items ?? []) {
      if (item.foodId) ids.add(item.foodId)
      if (item.dishId) {
        for (const ingredient of data.dishes.find((dish) => dish.id === item.dishId)?.ingredients ?? []) {
          ids.add(ingredient.foodId)
        }
      }
    }
    return ids
  }
  const newFoods = foodsOf(picked)
  const replacedOnly = [...foodsOf(current)].filter((foodId) => !newFoods.has(foodId))
  let boughtNames: string[] = []
  if (replacedOnly.length > 0) {
    try {
      const bought = await (deps.loadBoughtFoodIds ?? loadBoughtFoodIds)(owner, today)
      boughtNames = replacedOnly
        .filter((foodId) => bought.has(foodId))
        .map((foodId) => data.foods.find((food) => food.id === foodId)?.name ?? foodId)
    } catch {
      boughtNames = []
    }
  }

  const result = mealSwitch({
    date: fecha,
    meal,
    picked,
    houseOption: entry.option ?? picked,
    defaultOption: rotationOption(entry.slot, entry.diet.startsOn, fecha),
    perPerson,
    userId: owner.userId,
    batches: view.batches,
  })
  const { error } = await writeRpc('mcp_assign_own_option', {
    person: owner.userId,
    hid: owner.householdId,
    on_date: fecha,
    which_meal: meal,
    // Explícita, no el null de «vuelve al turno» de mealSwitch: asignar es fijar esta opción ese día.
    option_id: picked.id,
    for_house: result.kind === 'house',
    leaves_batch: result.kind === 'house' && result.dropped.length > 0,
  })
  if (error) {
    console.error('mcp', { tool: 'asignar_opcion_propia', reason: error.message })
    const known = Object.keys(REASONS).find((key) => error.message.includes(key))
    return fail(known ? REASONS[known] : 'No se ha podido guardar.')
  }
  const kept = result.kind === 'house' && view.people.length > 1
    ? keptOwnOption(data, fecha, meal, owner.userId, entry, picked.id)
    : null
  return {
    hecho: true,
    detalle: {
      comida: MEAL_LABEL[meal],
      fecha,
      // Para deshacer: cambiar_comida con esta opción.
      antes: current?.name ?? null,
      ahora: picked.name,
      para: perPerson ? 'solo yo' : 'la casa',
      recalculado: 'Macros, reservas y lista de la compra se recalculan con la nueva opción; no se ha movido stock ni descongelado nada.',
      ...(boughtNames.length > 0
        ? { aviso_sobrante: `Ya estaba comprado: ${boughtNames.join(', ')}. No se descompra nada y puede quedar sobrante.` }
        : {}),
      ...(kept ? { aviso: `Sigo teniendo elegida solo para mí «${kept.name}».` } : {}),
      ...(result.kind === 'house' && result.dropped.length > 0 ? { sale_de_la_tanda: true } : {}),
    },
  }
}

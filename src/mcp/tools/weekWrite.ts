import { addDays, formatWeekRange, mondayOf } from '@/lib/dates'
import { MEAL_LABEL, ROTATION_WEEKS, type MealType } from '@/lib/dietLabels'
import { blockOptions } from '@/lib/dayMenu'
import { eligibleDiets, dietsWithPlanRecords } from '@/lib/dietWeekImpact'
import { rotationShiftFor, rotationWeekOn } from '@/lib/diets'
import {
  batchMealsBrokenBy,
  cookDaysFor,
  MIN_BATCH_MEALS,
  proposeBatches,
  splitServings,
  type ChoiceChange,
} from '@/lib/planBatches'
import { COPY_WEEKS_BACK, copySourceWeeks, copyWeekChoices, withoutDoneMeals } from '@/lib/planCopy'
import { optionHasDish, type BatchMeal } from '@/lib/planResolve'
import { wholeWeekChanges, wholeWeekMissing, wholeWeekOpenDays, wholeWeekReach } from '@/lib/planWholeWeek'
import type { PlanWeek } from '@/lib/planWeek'
import type { Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { MEAL_NAME } from './planAwayData'
import { isDone, loadWeek, type LoadWeek } from './planWeekData'
import { pick } from './shoppingWrite'

// Tandas, semana de la rotación y elecciones de toda la semana (#476), con las reglas de «Plan».

const PLAN_DAYS_AHEAD = 27

export type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
const fail = (motivo: string): Outcome => ({ hecho: false, motivo })

const REASONS: Record<string, string> = {
  not_member: 'La persona del token no es de esta casa.',
  invalid_batch: 'Esa tanda no vale.',
  invalid_week: 'Esa semana no se puede cambiar.',
  invalid_choice: 'Alguna elección ya no vale.',
  out_of_range: 'Solo se puede cambiar de hoy en adelante.',
  not_found: 'Eso ya no existe.',
  cooking_batch_meals: 'Alguna de esas comidas ya está en otra tanda.',
}

async function write(tool: string, name: string, owner: Owner, args: Record<string, unknown>) {
  const { data, error } = await writeRpc(name, { person: owner.userId, hid: owner.householdId, ...args })
  if (!error) return { data: data as unknown, failed: null }
  console.error('mcp', { tool, reason: error.message })
  const known = Object.keys(REASONS).find((key) => error.message.includes(key))
  return { data: null, failed: fail(known ? REASONS[known] : 'No se ha podido guardar.') }
}

const mealOut = (meal: BatchMeal) => ({ fecha: meal.date, comida: MEAL_NAME[meal.meal] })
const saveArgs = (meals: BatchMeal[]) => meals.map((meal) => ({ plan_date: meal.date, meal: meal.meal }))

// ── Tandas ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export type BatchInput =
  | { accion: 'preparar'; plato?: string; comidas?: Array<{ fecha: string; comida: MealType }>; dia_cocinar?: string; semana?: string }
  | { accion: 'deshacer'; id?: string }

export async function batch(owner: Owner, input: BatchInput, today: string, load: LoadWeek = loadWeek): Promise<Outcome> {
  if (input.accion === 'deshacer') {
    if (!input.id) return fail('Di qué tanda (su id, en organizacion_del_plan).')
    const saved = await write('tanda', 'mcp_batch', owner, { action: 'deshacer', batch_id: input.id })
    // Igual que en la app: deshacerla no mueve stock.
    return saved.failed ?? { hecho: true, detalle: { deshecha: input.id } }
  }

  if (!input.plato) return fail('Di de qué plato es la tanda.')
  const monday = mondayOf(input.comidas?.map((meal) => meal.fecha).sort()[0] ?? input.semana ?? today)
  const week = await load(owner.householdId, monday)
  const dishes = [...week.dishes.values()]
  const dish = pick(dishes, input.plato, 'entre los platos de la casa')
  if (typeof dish === 'string') return fail(dish)

  const proposal = proposeBatches(week.days, week.dishes, week.people.length, today).find((item) => item.dish.id === dish.id)
  if (!proposal) {
    if (!dish.batchFriendly) return fail(`«${dish.name}» no está marcado como apto para tanda.`)
    const meals = week.days.flatMap((day) => day.meals).filter((meal) => meal.date >= today && optionHasDish(meal.option, dish.id))
    if (meals.some((meal) => meal.batchId !== null)) return fail(`«${dish.name}» ya está en una tanda esa semana.`)
    return fail(`«${dish.name}» sale ${meals.length} vez desde hoy esa semana: una tanda necesita al menos ${MIN_BATCH_MEALS}.`)
  }

  let meals = proposal.meals.map((meal) => ({ date: meal.date, meal: meal.meal }))
  if (input.comidas) {
    const wanted = input.comidas.map((meal) => ({ date: meal.fecha, meal: meal.comida }))
    const offered = (item: BatchMeal) => meals.some((meal) => meal.date === item.date && meal.meal === item.meal)
    const wrong = wanted.filter((item) => !offered(item))
    if (wrong.length > 0) {
      return fail(
        `Esas comidas no llevan «${dish.name}» o ya no se pueden: ${wrong.map((item) => `${MEAL_NAME[item.meal]} ${item.date}`).join(', ')}. Se puede con: ${meals.map((item) => `${MEAL_NAME[item.meal]} ${item.date}`).join(', ')}.`,
      )
    }
    meals = wanted
  }
  if (meals.length < MIN_BATCH_MEALS) return fail(`Una tanda necesita al menos ${MIN_BATCH_MEALS} comidas.`)

  const first = meals.map((meal) => meal.date).sort()[0]
  const days = cookDaysFor(meals, input.dia_cocinar ?? first, today)
  if (input.dia_cocinar && days.cookOn !== input.dia_cocinar) {
    return fail(`Ese día de cocinar no vale. Se puede: ${days.options.join(', ')}.`)
  }
  const saved = await write('tanda', 'mcp_batch', owner, {
    action: 'preparar',
    dish: dish.id,
    cook_on: days.cookOn,
    meals: saveArgs(meals),
  })
  if (saved.failed) return saved.failed
  const planned = proposal.meals.filter((meal) => meals.some((item) => item.date === meal.date && item.meal === meal.meal))
  const split = splitServings(planned, days.cookOn, dish.fridgeDays, week.people.length, dish.id)
  return {
    hecho: true,
    detalle: {
      // Para deshacer: tanda con accion «deshacer» y este id.
      id: saved.data,
      plato: dish.name,
      dia_cocinar: days.cookOn,
      comidas: meals.map(mealOut),
      raciones: split.servings,
      recien_hecho: split.fresh,
      nevera: split.fridge,
      congelador: split.freezer,
    },
  }
}

// ── Semana de la rotación ────────────────────────────────────────────────────────────────────────────────────────────

export type RotationInput = { lunes?: string; semana?: number; orden_normal?: boolean; dieta?: string }

export async function rotationWeek(owner: Owner, input: RotationInput, today: string, load: LoadWeek = loadWeek): Promise<Outcome> {
  if ((input.semana === undefined) === !input.orden_normal) return fail('Di la semana de la dieta o «orden_normal», una de las dos.')
  const monday = mondayOf(input.lunes ?? today)
  if (monday < mondayOf(today)) return fail('Las semanas pasadas no se cambian.')
  const week = await load(owner.householdId, monday)
  const eligible = eligibleDiets(week.diets, monday)
  if (eligible.length === 0) return fail('Esa semana no hay ninguna dieta con varias semanas que se pueda cambiar.')
  let diet = eligible[0]
  if (input.dieta) {
    const picked = pick(eligible, input.dieta, 'entre las dietas de esa semana')
    if (typeof picked === 'string') return fail(picked)
    diet = picked
  } else if (eligible.length > 1) {
    return fail(`Hay varias dietas esa semana: di cuál (${eligible.map((item) => item.name).join(' · ')}).`)
  }

  const shown = rotationWeekOn(diet, monday)
  const stored = diet.weekShifts.find((shift) => shift.fromMonday === monday)
  let next: number | null
  if (input.orden_normal) {
    if (!stored) return fail(`La semana del ${formatWeekRange(monday)} no tiene ningún cambio guardado: no hay nada que quitar.`)
    next = null
  } else {
    const wanted = ROTATION_WEEKS.slice(0, diet.rotationWeeks).find((item) => item === input.semana)
    if (!wanted) return fail(`«${diet.name}» tiene ${diet.rotationWeeks} semanas.`)
    if (wanted === shown) return fail(`«${diet.name}» ya va por la semana ${shown} esa semana.`)
    next = rotationShiftFor(diet, monday, wanted)
  }
  const saved = await write('cambiar_semana_rotacion', 'mcp_set_diet_week', owner, { diet: diet.id, from_monday: monday, week: next })
  if (saved.failed) return saved.failed
  return {
    hecho: true,
    detalle: {
      dieta: diet.name,
      lunes: monday,
      antes: { semana: shown, cambio_guardado: stored !== undefined },
      ahora: next === null ? 'orden normal' : next,
      // Para deshacer, llama otra vez con esto.
      deshacer: stored ? { lunes: monday, semana: stored.week } : { lunes: monday, orden_normal: true },
      ...(dietsWithPlanRecords(week.days).includes(diet.id)
        ? { aviso: 'Las elecciones y tandas de esa semana dejan de verse; volver al orden normal las recupera.' }
        : {}),
    },
  }
}

// ── Elecciones de la casa en toda la semana ──────────────────────────────────────────────────────────────────────────

export type PreviousChoice = { fecha: string; comida: MealType; opcion_id: string | null; desde_dia?: string | null }
export type WeekChoicesInput =
  | { accion: 'toda_la_semana'; comida?: MealType; opcion?: string; lunes?: string }
  | { accion: 'copiar'; desde_lunes?: string; lunes?: string }
  | { accion: 'restaurar'; antes?: PreviousChoice[] }

const optionName = (week: PlanWeek, id: string | null) =>
  week.diets.flatMap((diet) => diet.slots.flatMap((slot) => slot.allOptions)).find((option) => option.id === id)?.name

// Lo que había elegido la casa en cada comida que se reescribe (null = nada guardado), para reponerlo.
const previousOf = (week: PlanWeek, changes: ChoiceChange[]) =>
  changes.map((change) => {
    const saved = week.records.choices.find((choice) => choice.date === change.date && choice.meal === change.meal)
    return {
      fecha: change.date,
      comida: MEAL_NAME[change.meal],
      opcion_id: saved?.optionId ?? null,
      opcion: saved ? (optionName(week, saved.optionId) ?? null) : null,
      desde_dia: saved?.fromDate ?? null,
    }
  })

async function saveChoices(owner: Owner, changes: ChoiceChange[], dropped: BatchMeal[]) {
  return write('elecciones_semana', 'mcp_save_week', owner, {
    choices: changes.map((change) => ({
      plan_date: change.date,
      meal: change.meal,
      option_id: change.optionId,
      ...(change.fromDate ? { from_date: change.fromDate } : {}),
    })),
    dropped: saveArgs(dropped),
  })
}

const batchNote = (count: number) => (count > 0 ? { salen_de_su_tanda: count } : {})
const outOfWindow = (monday: string, today: string) => monday < mondayOf(today) || monday > addDays(today, PLAN_DAYS_AHEAD)
const WINDOW = 'Solo se puede cambiar esta semana y las cuatro siguientes.'

export async function weekChoices(owner: Owner, input: WeekChoicesInput, today: string, load: LoadWeek = loadWeek): Promise<Outcome> {
  if (input.accion === 'restaurar') {
    if (!input.antes?.length) return fail('Faltan las elecciones de antes (el «antes» que devolvió la otra acción).')
    const open = input.antes.filter((item) => item.fecha >= today && item.fecha <= addDays(today, PLAN_DAYS_AHEAD))
    if (open.length === 0) return fail(WINDOW)
    const mondays = [...new Set(open.map((item) => mondayOf(item.fecha)))]
    const weeks = new Map(await Promise.all(mondays.map(async (monday) => [monday, await load(owner.householdId, monday)] as const)))
    const changes: ChoiceChange[] = open.flatMap((item) => {
      const week = weeks.get(mondayOf(item.fecha))!
      const planned = week.days.flatMap((day) => day.meals).find((meal) => meal.date === item.fecha && meal.meal === item.comida)
      if (planned && isDone(week)(planned)) return []
      return [{ date: item.fecha, meal: item.comida, optionId: item.opcion_id, ...(item.desde_dia ? { fromDate: item.desde_dia } : {}) }]
    })
    if (changes.length === 0) return fail('Todo eso ya está confirmado: no se cambia.')
    const dropped = mondays.flatMap((monday) => {
      const week = weeks.get(monday)!
      return batchMealsBrokenBy(week.days, week.records.batches, changes)
    })
    const saved = await saveChoices(owner, changes, dropped)
    if (saved.failed) return saved.failed
    return {
      hecho: true,
      detalle: {
        repuestas: changes.length,
        ...(changes.length < input.antes.length ? { sin_tocar: input.antes.length - changes.length } : {}),
        ...batchNote(dropped.length),
        nota: 'Las comidas que salieron de su tanda no vuelven a ella.',
      },
    }
  }

  const monday = mondayOf(input.lunes ?? today)
  if (outOfWindow(monday, today)) return fail(WINDOW)

  if (input.accion === 'toda_la_semana') {
    const meal = input.comida
    if (!meal || !input.opcion) return fail('Di la comida y la opción.')
    const week = await load(owner.householdId, monday)
    const offered = week.days
      .filter((day) => day.date >= today)
      .flatMap((day) => day.meals.filter((item) => item.meal === meal && item.option))
      .flatMap((item) => blockOptions(item.slot.options))
    const options = [...new Map(offered.filter((item) => !item.outOfSlot).map((item) => [item.id, item])).values()]
    const picked = pick(options, input.opcion, 'entre las opciones de esa comida')
    if (typeof picked === 'string') return fail(picked)
    const open = wholeWeekOpenDays(week.days, meal, picked, today, isDone(week))
    const changes = wholeWeekChanges(open.days, meal, picked, today)
    const reach = wholeWeekReach(open.days, meal, picked, today)
    const missing = wholeWeekMissing(open.days, meal, picked, today)
    const info = {
      comida: MEAL_LABEL[meal],
      opcion: picked.name,
      queda_en_dias: reach,
      ...(missing.length > 0 ? { dias_sin_esa_opcion: missing } : {}),
      ...(open.kept ? { aviso: 'Lo de hoy ya confirmado no cambia.' } : {}),
    }
    if (changes.length === 0) return fail(`Ya la tiene en todos los días que quedan (${reach}): no se cambia nada.`)
    const dropped = batchMealsBrokenBy(week.days, week.records.batches, changes)
    const saved = await saveChoices(owner, changes, dropped)
    if (saved.failed) return saved.failed
    // Para deshacer: accion «restaurar» con este «antes».
    return { hecho: true, detalle: { ...info, antes: previousOf(week, changes), ...batchNote(dropped.length) } }
  }

  const from = input.desde_lunes ? mondayOf(input.desde_lunes) : addDays(monday, -7)
  if (!copySourceWeeks(monday).includes(from)) return fail(`Se copia de una de las ${COPY_WEEKS_BACK} semanas anteriores a la de destino.`)
  const [source, target] = await Promise.all([load(owner.householdId, from), load(owner.householdId, monday)])
  const { changes, kept } = withoutDoneMeals(copyWeekChoices(source.days, target.days, today), target.days, isDone(target))
  if (changes.length === 0) {
    return fail(kept ? 'Lo de hoy ya confirmado no cambia y no hay nada más que copiar.' : 'No había nada que copiar.')
  }
  const dropped = batchMealsBrokenBy(target.days, target.records.batches, changes)
  const saved = await saveChoices(owner, changes, dropped)
  if (saved.failed) return saved.failed
  return {
    hecho: true,
    detalle: {
      desde_lunes: from,
      lunes: monday,
      copiadas: changes.length,
      antes: previousOf(target, changes),
      ...(kept ? { aviso: 'Lo de hoy ya confirmado no cambia.' } : {}),
      ...batchNote(dropped.length),
    },
  }
}


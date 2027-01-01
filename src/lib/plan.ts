import type { PlannedChoice } from '@/lib/dietChoicesPlan'
import { DELETE_FAILED, LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { addDays, daysBetween, mondayOf, todayInMadrid } from '@/lib/dates'
import { MEAL_ORDER, type MealType, type Weekday } from '@/lib/dietLabels'
import { fetchDiet, fetchDiets } from '@/lib/diets'
import { RANGE_MAX_DAYS } from '@/lib/mealRange'
import { effectiveAway, removalFor, type AwayRule, type AwayRuleInput } from '@/lib/planAwayRules'
import { chosenOption, dietForMeal, relevantDietIds, slotFor } from '@/lib/dayMenu'
import type { ChoiceChange } from '@/lib/planBatches'
import {
  optionHasDish,
  type BatchMeal,
  type CookingBatch,
  type PersonChoice,
  type PlanAway,
  type PlanRecords,
} from '@/lib/planResolve'
import { failure, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

const GONE_MESSAGE = 'Ya no existe. Vuelve al plan y recarga.'
const DAYS_PER_WEEK = 7
const AWAY_RANGE_INVALID = `Elige de 1 a ${RANGE_MAX_DAYS} días, de hoy en adelante.`
const RULE_COLUMNS = 'id, user_id, meal, weekdays, starts_on, ends_on'

type ChoiceRow = { plan_date: string; meal: MealType; option_id: string; from_date?: string | null }
type AwayRow = { plan_date: string; meal: MealType; user_id: string }
type PersonChoiceRow = AwayRow & { option_id: string; from_date?: string | null }
type RuleRow = {
  id: string
  user_id: string
  meal: MealType
  weekdays: number[]
  starts_on: string
  ends_on: string | null
}
type BatchMealRow = {
  plan_date: string
  meal: MealType
  cooking_batches: { id: string; dish_id: string; cook_on: string } | null
}

const toAway = (rows: AwayRow[]): PlanAway[] =>
  rows.map((row) => ({ date: row.plan_date, meal: row.meal, userId: row.user_id }))

const toPersonChoice = (row: PersonChoiceRow): PersonChoice => ({
  date: row.plan_date,
  meal: row.meal,
  userId: row.user_id,
  optionId: row.option_id,
  ...(row.from_date ? { fromDate: row.from_date } : {}),
})

const toRule = (row: RuleRow): AwayRule => ({
  id: row.id,
  userId: row.user_id,
  meal: row.meal,
  weekdays: [...row.weekdays].sort((a, b) => a - b) as Weekday[],
  startsOn: row.starts_on,
  endsOn: row.ends_on,
})

const datesBetween = (from: string, to: string) =>
  Array.from({ length: daysBetween(from, to) + 1 }, (_, index) => addDays(from, index))

// Agrupa las comidas de la semana por tanda; una fila sin tanda (no debería pasar) se descarta.
function groupBatches(rows: BatchMealRow[]): CookingBatch[] {
  const batches = new Map<string, CookingBatch>()
  for (const row of rows) {
    const batch = row.cooking_batches
    if (!batch) continue
    const meal: BatchMeal = { date: row.plan_date, meal: row.meal }
    const current = batches.get(batch.id)
    batches.set(
      batch.id,
      current
        ? { ...current, meals: [...current.meals, meal] }
        : { id: batch.id, dishId: batch.dish_id, cookOn: batch.cook_on, meals: [meal] },
    )
  }
  return [...batches.values()]
}

// Elecciones, ausencias y tandas de la semana que empieza en `monday`.
export function fetchPlanRecords(householdId: string, monday: string): Promise<Result<PlanRecords>> {
  return fetchPlanRange(householdId, monday, addDays(monday, DAYS_PER_WEEK - 1))
}

// Lo elegido en «Plan» de `from` en adelante, de la casa y de cada persona (para «Elige tus opciones»).
export async function fetchUpcomingChoices(householdId: string, from: string): Promise<Result<PlannedChoice[]>> {
  const upcoming = (table: 'plan_choices' | 'plan_person_choices') =>
    // Lo traído de otro día no es una elección para «Elige tus opciones» (#453).
    supabase.from(table).select('plan_date, option_id').eq('household_id', householdId).gte('plan_date', from).is('from_date', null).order('plan_date')
  const [house, personal] = await Promise.all([upcoming('plan_choices'), upcoming('plan_person_choices')])
  if (house.error || personal.error) return failure(LOAD_FAILED)
  const toChoices = (rows: unknown, isPersonal: boolean): PlannedChoice[] =>
    (rows as Array<{ plan_date: string; option_id: string }>).map((row) => ({
      date: row.plan_date,
      optionId: row.option_id,
      personal: isPersonal,
    }))
  return { data: [...toChoices(house.data, false), ...toChoices(personal.data, true)], error: null }
}

// Elecciones, ausencias y tandas entre `from` y `to` (ambos incluidos). Las ausencias son las efectivas: las
// marcadas a mano más las de las reglas semanales, menos los días anulados.
export async function fetchPlanRange(householdId: string, from: string, to: string): Promise<Result<PlanRecords>> {
  const inRange = <T extends { eq: (c: string, v: string) => T; gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(
    query: T,
  ) => query.eq('household_id', householdId).gte('plan_date', from).lte('plan_date', to)

  const [choices, personChoices, away, batchMeals, rules, skips] = await Promise.all([
    inRange(supabase.from('plan_choices').select('plan_date, meal, option_id, from_date')),
    inRange(supabase.from('plan_person_choices').select('plan_date, meal, user_id, option_id, from_date')),
    inRange(supabase.from('plan_away').select('plan_date, meal, user_id')),
    inRange(supabase.from('cooking_batch_meals').select('plan_date, meal, cooking_batches(id, dish_id, cook_on)')),
    supabase
      .from('plan_away_rules')
      .select(RULE_COLUMNS)
      .eq('household_id', householdId)
      .lte('starts_on', to)
      .or(`ends_on.is.null,ends_on.gte.${from}`),
    inRange(supabase.from('plan_away_skips').select('plan_date, meal, user_id')),
  ])
  if (choices.error || personChoices.error || away.error || batchMeals.error || rules.error || skips.error) {
    return failure(LOAD_FAILED)
  }

  const weekly = (rules.data as unknown as RuleRow[]).map(toRule)
  const dates = datesBetween(from, to)
  return {
    data: {
      choices: (choices.data as unknown as ChoiceRow[]).map((row) => ({
        date: row.plan_date,
        meal: row.meal,
        optionId: row.option_id,
        ...(row.from_date ? { fromDate: row.from_date } : {}),
      })),
      personChoices: (personChoices.data as unknown as PersonChoiceRow[]).map(toPersonChoice),
      away: effectiveAway(
        toAway(away.data as unknown as AwayRow[]),
        weekly,
        toAway(skips.data as unknown as AwayRow[]),
        dates,
      ),
      ruleAway: effectiveAway([], weekly, [], dates),
      batches: groupBatches(batchMeals.data as unknown as BatchMealRow[]),
    },
    error: null,
  }
}

// optionId null = volver a la primera opción. `dropped`: comidas que salen de su tanda por el cambio.
export async function savePlan(householdId: string, changes: ChoiceChange[], dropped: BatchMeal[]): Promise<Result<null>> {
  const { error } = await supabase.rpc('save_plan', {
    hid: householdId,
    choices: changes.map((change) => ({
      plan_date: change.date,
      meal: change.meal,
      option_id: change.optionId,
      ...(change.fromDate ? { from_date: change.fromDate } : {}),
    })),
    dropped_batch_meals: dropped.map((meal) => ({ plan_date: meal.date, meal: meal.meal })),
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}

// El interruptor «Fuera» de una comida: la base de datos decide si toca la ausencia marcada a mano o anula la
// regla semanal ese día.
export async function setAway(householdId: string, entry: PlanAway, away: boolean): Promise<Result<null>> {
  const { error } = await supabase.rpc('set_plan_away', {
    hid: householdId,
    on_date: entry.date,
    which_meal: entry.meal,
    person: entry.userId,
    away,
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}

export async function fetchAwayRules(householdId: string): Promise<Result<AwayRule[]>> {
  const { data, error } = await supabase
    .from('plan_away_rules')
    .select(RULE_COLUMNS)
    .eq('household_id', householdId)
    .order('starts_on')
  if (error) return failure(LOAD_FAILED)
  return { data: (data as unknown as RuleRow[]).map(toRule), error: null }
}

export async function createAwayRule(householdId: string, input: AwayRuleInput): Promise<Result<null>> {
  const { error } = await supabase.from('plan_away_rules').insert({
    household_id: householdId,
    user_id: input.userId,
    meal: input.meal,
    weekdays: input.weekdays,
    starts_on: input.startsOn,
    ends_on: input.endsOn,
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}

// Quita la regla sin reescribir el pasado (ver removalFor). La RLS no toca las filas que no se pueden quitar.
export async function removeAwayRule(rule: AwayRule, today = todayInMadrid()): Promise<Result<null>> {
  const removal = removalFor(rule, today)
  const table = supabase.from('plan_away_rules')
  const query = removal.kind === 'delete' ? table.delete() : table.update({ ends_on: removal.endsOn })
  const { data, error } = await query.eq('id', rule.id).select('id')
  if (error) return failure(catalogErrorMessage(error, DELETE_FAILED))
  if (data.length === 0) return failure(GONE_MESSAGE)
  markPlanChanged()
  return { data: null, error: null }
}

const AWAY_KEY = 'household_id,plan_date,meal,user_id'
const AWAY_PAGE = 1000

const toAwayRows = (householdId: string, entries: PlanAway[]) =>
  entries.map((entry) => ({ household_id: householdId, plan_date: entry.date, meal: entry.meal, user_id: entry.userId }))

// Lo marcado a mano desde `from` en adelante (sin reglas semanales). Por páginas: PostgREST corta en 1000 filas.
export async function fetchManualAway(householdId: string, from: string): Promise<Result<PlanAway[]>> {
  const rows: AwayRow[] = []
  for (let start = 0; ; start += AWAY_PAGE) {
    const { data, error } = await supabase
      .from('plan_away')
      .select('plan_date, meal, user_id')
      .eq('household_id', householdId)
      .gte('plan_date', from)
      .order('plan_date')
      .order('user_id')
      .order('meal')
      .range(start, start + AWAY_PAGE - 1)
    if (error) return failure(LOAD_FAILED)
    rows.push(...(data as unknown as AwayRow[]))
    if (data.length < AWAY_PAGE) return { data: toAway(rows), error: null }
  }
}

// Ausencias de varios días a la vez: las cinco comidas de cada fecha para cada persona. Las comidas que ese día
// no existen en la dieta no molestan: el plan y la compra solo miran las del menú. Devuelve solo las que no
// estaban ya marcadas: son las que «Deshacer» tiene que borrar.
export async function setAwayRange(householdId: string, dates: string[], userIds: string[]): Promise<Result<PlanAway[]>> {
  const today = todayInMadrid()
  if (dates.length < 1 || dates.length > RANGE_MAX_DAYS || dates.some((date) => date < today)) {
    return failure(AWAY_RANGE_INVALID)
  }
  const entries = dates.flatMap((date) => MEAL_ORDER.flatMap((meal) => userIds.map((userId) => ({ date, meal, userId }))))
  const { data, error } = await supabase
    .from('plan_away')
    .upsert(toAwayRows(householdId, entries), { onConflict: AWAY_KEY, ignoreDuplicates: true })
    .select('plan_date, meal, user_id')
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: toAway(data as unknown as AwayRow[]), error: null }
}

// Repone exactamente esas ausencias (deshacer una retirada).
export async function addAwayEntries(householdId: string, entries: PlanAway[]): Promise<Result<null>> {
  if (entries.length === 0) return { data: null, error: null }
  const { error } = await supabase
    .from('plan_away')
    .upsert(toAwayRows(householdId, entries), { onConflict: AWAY_KEY, ignoreDuplicates: true })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}

// Borra exactamente esas ausencias marcadas a mano (las reglas no se tocan). PostgREST no borra una lista de
// claves compuestas: se agrupa por persona y mismas comidas, para que cada borrado no alcance ninguna fila de más.
export async function removeAwayEntries(householdId: string, entries: PlanAway[]): Promise<Result<null>> {
  const byDay = new Map<string, PlanAway[]>()
  for (const entry of entries) {
    const key = `${entry.userId}|${entry.date}`
    byDay.set(key, [...(byDay.get(key) ?? []), entry])
  }
  const groups = new Map<string, { userId: string; meals: MealType[]; dates: string[] }>()
  for (const day of byDay.values()) {
    const meals = MEAL_ORDER.filter((meal) => day.some((entry) => entry.meal === meal))
    const { userId, date } = day[0]
    const key = `${userId}|${meals.join(',')}`
    const group = groups.get(key)
    groups.set(key, { userId, meals, dates: [...(group?.dates ?? []), date] })
  }
  for (const group of groups.values()) {
    const { error } = await supabase
      .from('plan_away')
      .delete()
      .eq('household_id', householdId)
      .eq('user_id', group.userId)
      .in('plan_date', group.dates)
      .in('meal', group.meals)
    if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  }
  if (groups.size > 0) markPlanChanged()
  return { data: null, error: null }
}

export async function createBatch(
  householdId: string,
  input: { dishId: string; cookOn: string; meals: BatchMeal[] },
): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('create_cooking_batch', {
    hid: householdId,
    dish: input.dishId,
    cook_on: input.cookOn,
    meals: input.meals.map((meal) => ({ plan_date: meal.date, meal: meal.meal })),
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data, error: null }
}

export async function deleteBatch(batchId: string): Promise<Result<null>> {
  const { data, error } = await supabase.from('cooking_batches').delete().eq('id', batchId).select('id')
  if (error) return failure(catalogErrorMessage(error, DELETE_FAILED))
  if (data.length === 0) return failure(GONE_MESSAGE)
  markPlanChanged()
  return { data: null, error: null }
}

export type PersonChoiceChange = { date: string; meal: MealType; userId: string; optionId: string | null; fromDate?: string }

// Opción por persona; optionId null = vuelve a la de la casa.
export async function setPersonChoices(householdId: string, changes: PersonChoiceChange[]): Promise<Result<null>> {
  const { error } = await supabase.rpc('set_person_choices', {
    hid: householdId,
    choices: changes.map((change) => ({
      plan_date: change.date,
      meal: change.meal,
      user_id: change.userId,
      option_id: change.optionId,
      ...(change.fromDate ? { from_date: change.fromDate } : {}),
    })),
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}

export type BringInput = {
  date: string
  meal: MealType
  fromDate: string
  optionId: string
  // null = para toda la casa (borra las elecciones personales de esa comida).
  userId: string | null
  // La comida sale de su tanda (solo para la casa).
  leavesBatch: boolean
}

// Issue 453: la comida de otro día, en una transacción.
export async function bringMeal(householdId: string, input: BringInput): Promise<Result<null>> {
  const { error } = await supabase.rpc('bring_meal', {
    hid: householdId,
    to_date: input.date,
    which_meal: input.meal,
    source_date: input.fromDate,
    picked: input.optionId,
    ...(input.userId ? { for_person: input.userId } : {}),
    leaves_batch: input.leavesBatch,
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}

// Quienes salen de la tanda en alguna de sus comidas porque su opción propia no lleva el plato. La elección se
// resuelve como en «Plan»: la que ya no es del bloque de ese día no cuenta (esa persona come la de la casa).
async function fetchBatchOptOuts(householdId: string, dishId: string, meals: BatchMeal[]): Promise<Result<PlanAway[]>> {
  const choices = await supabase
    .from('plan_person_choices')
    .select('plan_date, meal, user_id, option_id, from_date')
    .eq('household_id', householdId)
    .in('plan_date', [...new Set(meals.map((meal) => meal.date))])
  if (choices.error) return failure(LOAD_FAILED)
  const own = (choices.data as unknown as PersonChoiceRow[])
    .map(toPersonChoice)
    .filter((choice) => meals.some((meal) => meal.date === choice.date && meal.meal === choice.meal))
  if (own.length === 0) return { data: [], error: null }

  const summaries = await fetchDiets(householdId)
  if (summaries.error) return failure(LOAD_FAILED)
  const dietIdOf = (choice: PersonChoice) => dietForMeal(summaries.data, choice.date, choice.meal)?.id
  // Lo traído de otro día puede venir de otra dieta de su semana.
  const ids = own.flatMap((choice) => [
    ...(dietIdOf(choice) ? [dietIdOf(choice)!] : []),
    ...(choice.fromDate ? relevantDietIds(summaries.data, mondayOf(choice.date)) : []),
  ])
  const loaded = await Promise.all([...new Set(ids)].map((id) => fetchDiet(id)))
  if (loaded.some((result) => result.error)) return failure(LOAD_FAILED)
  const diets = new Map(loaded.flatMap((result) => (result.data ? [[result.data.id, result.data] as const] : [])))

  const out = own.filter((choice) => {
    const diet = diets.get(dietIdOf(choice) ?? '')
    const slot = diet ? slotFor(diet, choice.date, choice.meal) : null
    const option = slot ? chosenOption(slot, choice, diets.values()) : undefined
    return option !== undefined && !optionHasDish(option, dishId)
  })
  return { data: out.map(({ date, meal, userId }) => ({ date, meal, userId })), error: null }
}

// Todas las comidas de una tanda y quién no cuenta en ellas (`away` = fuera según el plan ∪ fuera de la tanda por su
// opción propia): fetchPlanRecords recorta la tanda a la semana.
export async function fetchBatchPlan(
  householdId: string,
  batchId: string,
): Promise<Result<{ meals: BatchMeal[]; away: PlanAway[] }>> {
  const meals = await supabase
    .from('cooking_batch_meals')
    .select('plan_date, meal, cooking_batches(dish_id)')
    .eq('household_id', householdId)
    .eq('batch_id', batchId)
  if (meals.error) return failure(LOAD_FAILED)
  const rows = meals.data as unknown as Array<{ plan_date: string; meal: MealType; cooking_batches: { dish_id: string } | null }>
  const batchMeals = rows.map((row): BatchMeal => ({ date: row.plan_date, meal: row.meal }))
  const dishId = rows[0]?.cooking_batches?.dish_id
  const dates = [...new Set(rows.map((row) => row.plan_date))]
  const [optOuts, away, rules, skips] = await Promise.all([
    dishId ? fetchBatchOptOuts(householdId, dishId, batchMeals) : Promise.resolve({ data: [] as PlanAway[], error: null }),
    supabase.from('plan_away').select('plan_date, meal, user_id').eq('household_id', householdId).in('plan_date', dates),
    supabase.from('plan_away_rules').select(RULE_COLUMNS).eq('household_id', householdId),
    supabase
      .from('plan_away_skips')
      .select('plan_date, meal, user_id')
      .eq('household_id', householdId)
      .in('plan_date', dates),
  ])
  if (optOuts.error || away.error || rules.error || skips.error) return failure(LOAD_FAILED)
  const absent = effectiveAway(
    toAway(away.data as unknown as AwayRow[]),
    (rules.data as unknown as RuleRow[]).map(toRule),
    toAway(skips.data as unknown as AwayRow[]),
    dates,
  )
  return {
    data: { meals: batchMeals, away: [...absent, ...optOuts.data] },
    error: null,
  }
}

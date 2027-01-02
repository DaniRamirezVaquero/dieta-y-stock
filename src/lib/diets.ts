import { DELETE_FAILED, SAVE_FAILED, catalogErrorMessage, importErrorMessage } from '@/lib/catalogErrors'
import { addDays, daysBetween, mondayOf } from '@/lib/dates'
import { MEAL_ORDER, isRotationWeek, type MealType, type RotationWeek, type Weekday } from '@/lib/dietLabels'
import { resolveSlot, type RawOption } from '@/lib/dietOptions'
import type { ImportPayload } from '@/lib/dietPayload'
import { formatNumber } from '@/lib/nutrition'
import { failure, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

// «Desde el lunes fromMonday, la dieta va por la semana week» (tabla diet_week_shifts).
export type WeekShift = { fromMonday: string; week: RotationWeek }
export type DietSummary = {
  id: string
  name: string
  startsOn: string
  firstMeal: MealType
  rotationWeeks: RotationWeek
  // Ascendentes por fromMonday.
  weekShifts: WeekShift[]
}
export type DietItem = {
  // Solo en un alimento suelto de una opción propia: con él, el motor lo trata como principal (issue 114).
  mainRole?: MainItemRole | null
  id: string
  dishId: string | null
  foodId: string | null
  name: string
  amount: number | null
  unitName: string | null
  unitGrams: number | null
  // Issue 244: el alimento que sustituye, en la versión de quien no come el original (foodExclusions.ts).
  replaces?: string
}
// Un «o» dentro de una opción: sus alternativas en orden; selectedId = la elegida.
export type MainItemRole = 'main_protein' | 'main_carb'
export type ItemGroup = { group: number; alternatives: DietItem[]; selectedId: string }
// items = lo que se come: el elegido de cada «o» y, en el desayuno, el café con leche.
export type DietOption = {
  // Issue 453: traída de otro día (la fecha de origen). `outOfSlot`: además no es del bloque de ese día.
  broughtFrom?: string
  outOfSlot?: true
  id: string
  name: string
  description: string | null
  selected: boolean
  // Creada desde «Plan», no importada.
  own: boolean
  // Fase 67: id de la opción propia de la casa de la que viene (solo si es propia y sigue en la casa). Editar o
  // borrar la propia se hace con ese id (`ownOption.ts`), no con el de esta fila.
  ownOptionId?: string
  // Fase 67: propia cuya opción de la casa se borró pero se queda porque ya se comió con ella; no se ofrece.
  archived?: true
  items: DietItem[]
  itemGroups: ItemGroup[]
  // Issue 244: en la versión personalizada de alguien, la opción tal como la dicta la dieta.
  base?: DietOption
  // Propias idénticas a esta (de la dieta) que no se enseñan aparte; al guardar siguen su marca.
  twins?: Array<{ id: string; ownOptionId: string | null; selected: boolean }>
}
// options = las marcadas (si un bloque no tuviera ninguna, todas); allOptions = todas, en su orden.
export type DietSlot = {
  id: string
  meal: MealType
  week: RotationWeek | null
  weekday: Weekday | null
  isFree: boolean
  options: DietOption[]
  allOptions: DietOption[]
}
// El café con leche de cada desayuno (por persona); null = sin café o sin leche. Sin `chosen` nadie lo ha elegido
// todavía y se puede proponer; con él, esos null son la elección y no se pisan.
export type BreakfastDrink = {
  coffeeFoodId: string | null
  coffeeName: string | null
  milkFoodId: string | null
  milkName: string | null
  milkGrams: number
  chosen: boolean
}
export type Diet = DietSummary & { slots: DietSlot[]; breakfastDrink: BreakfastDrink }
export type DietChoicesInput = {
  options: Array<{ id: string; selected: boolean }>
  // Solo elementos de un «o».
  items: Array<{ id: string; selected: boolean }>
  // null = no tocar el café con leche.
  drink: { coffeeFoodId: string | null; milkFoodId: string | null; milkGrams: number } | null
}
export type LatestDrink = Omit<BreakfastDrink, 'coffeeName' | 'milkName' | 'chosen'>
export type DietStatus = 'current' | 'upcoming' | 'past'
export type TimelineEntry = { diet: DietSummary; status: DietStatus; endsOn: string | null }

const GONE_MESSAGE = 'Ya no existe. Vuelve a la lista y recarga.'
const DAYS_PER_WEEK = 7

const DIET_COLUMNS = 'id, name, starts_on, first_meal, rotation_weeks, diet_week_shifts(from_monday, week)'
const DRINK_COLUMNS = 'breakfast_coffee_food_id, breakfast_milk_food_id, breakfast_milk_g, breakfast_drink_chosen'
// diets tiene dos FK a foods: los embeds desde la dieta necesitan la pista de la FK.
const DIET_DETAIL_COLUMNS = `${DIET_COLUMNS}, ${DRINK_COLUMNS}, coffee:foods!diets_breakfast_coffee_fkey(name), milk:foods!diets_breakfast_milk_fkey(name), diet_slots(id, meal, week, weekday, is_free, diet_options(id, position, name, description, selected, is_own, own_option_id, diet_option_items(id, position, amount, dish_id, food_id, main_role, alt_group, selected, dishes(name), foods(name), food_units(name, grams))))`

type SummaryRow = {
  id: string
  name: string
  starts_on: string
  first_meal: MealType
  rotation_weeks: number
  diet_week_shifts: Array<{ from_monday: string; week: number }> | null
}
type DrinkRow = {
  breakfast_coffee_food_id: string | null
  breakfast_milk_food_id: string | null
  breakfast_milk_g: number
  breakfast_drink_chosen: boolean
}
type DietRow = SummaryRow & DrinkRow & {
  coffee: { name: string } | null
  milk: { name: string } | null
  diet_slots: Array<{
    id: string
    meal: MealType
    week: number | null
    weekday: number | null
    is_free: boolean
    diet_options: Array<{
      id: string
      position: number
      name: string
      description: string | null
      selected: boolean
      is_own: boolean
      own_option_id: string | null
      diet_option_items: Array<{
        id: string
        position: number
        amount: number | null
        dish_id: string | null
        food_id: string | null
        main_role?: MainItemRole | null
        alt_group: number | null
        selected: boolean
        dishes: { name: string } | null
        foods: { name: string } | null
        food_units: { name: string; grams: number } | null
      }>
    }>
  }>
}

// La base ya lo garantiza con checks; fuera de rango no hay semana (null) en vez de un cast.
const toRotationWeek = (value: number): RotationWeek | null => (isRotationWeek(value) ? value : null)

function toWeekShifts(rows: SummaryRow['diet_week_shifts']): WeekShift[] {
  const shifts = (rows ?? []).flatMap((row) => {
    const week = toRotationWeek(row.week)
    return week ? [{ fromMonday: row.from_monday, week }] : []
  })
  return shifts.sort((a, b) => a.fromMonday.localeCompare(b.fromMonday))
}

const toSummary = (row: SummaryRow): DietSummary => ({
  id: row.id,
  name: row.name,
  startsOn: row.starts_on,
  firstMeal: row.first_meal,
  rotationWeeks: toRotationWeek(row.rotation_weeks) ?? 1,
  weekShifts: toWeekShifts(row.diet_week_shifts),
})

// Orden de los bloques: comida, semana y día (los «todos los días», con null, primero).
function compareSlots(a: DietSlot, b: DietSlot): number {
  return (
    MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal) ||
    (a.week ?? 0) - (b.week ?? 0) ||
    (a.weekday ?? 0) - (b.weekday ?? 0)
  )
}

type OptionRow = DietRow['diet_slots'][number]['diet_options'][number]

const byPosition = <T extends { position: number }>(rows: T[]): T[] => [...rows].sort((a, b) => a.position - b.position)

const toRawOption = (option: OptionRow): RawOption => ({
  id: option.id,
  name: option.name,
  description: option.description,
  selected: option.selected,
  own: option.is_own,
  // `own_option_id` falta en los datos de antes de la fase 67 (undefined): sin enlace, pero no archivada.
  ownOptionId: option.own_option_id,
  archived: option.is_own && option.own_option_id === null,
  items: byPosition(option.diet_option_items).map((item) => ({
    id: item.id,
    dishId: item.dish_id,
    foodId: item.food_id,
    name: item.dishes?.name ?? item.foods?.name ?? '',
    amount: item.amount,
    unitName: item.food_units?.name ?? null,
    unitGrams: item.food_units?.grams ?? null,
    ...(item.main_role ? { mainRole: item.main_role } : {}),
    altGroup: item.alt_group,
    selected: item.selected,
  })),
})

const toDrink = (row: DietRow): BreakfastDrink => ({
  coffeeFoodId: row.breakfast_coffee_food_id,
  coffeeName: row.coffee?.name ?? null,
  milkFoodId: row.breakfast_milk_food_id,
  milkName: row.milk?.name ?? null,
  milkGrams: row.breakfast_milk_g,
  chosen: row.breakfast_drink_chosen,
})

function toDiet(row: DietRow): Diet {
  const breakfastDrink = toDrink(row)
  const slots = row.diet_slots.map((slot) =>
    resolveSlot(
      {
        id: slot.id,
        meal: slot.meal,
        week: slot.week === null ? null : toRotationWeek(slot.week),
        weekday: slot.weekday as Weekday | null,
        isFree: slot.is_free,
        options: byPosition(slot.diet_options).map(toRawOption),
      },
      breakfastDrink,
    ),
  )
  return { ...toSummary(row), breakfastDrink, slots: slots.sort(compareSlots) }
}

export async function fetchDiets(householdId: string): Promise<Result<DietSummary[]>> {
  const { data, error } = await supabase
    .from('diets')
    .select(DIET_COLUMNS)
    .eq('household_id', householdId)
    .order('starts_on', { ascending: false })

  if (error) return failure(error.message)
  return { data: (data as unknown as SummaryRow[]).map(toSummary), error: null }
}

export async function fetchDiet(dietId: string): Promise<Result<Diet | null>> {
  const { data, error } = await supabase.from('diets').select(DIET_DETAIL_COLUMNS).eq('id', dietId).maybeSingle()

  if (error) return failure(error.message)
  return { data: data ? toDiet(data as unknown as DietRow) : null, error: null }
}

export async function deleteDiet(dietId: string): Promise<Result<null>> {
  const { data, error } = await supabase.from('diets').delete().eq('id', dietId).select('id')
  if (error) return failure(catalogErrorMessage(error, DELETE_FAILED))
  if (data.length === 0) return failure(GONE_MESSAGE)
  markPlanChanged()
  return { data: null, error: null }
}

export async function importDiet(householdId: string, payload: ImportPayload): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('import_diet', { hid: householdId, payload })
  if (error) return failure(importErrorMessage(error))
  markPlanChanged()
  return { data, error: null }
}

// Guarda (o, con week null, quita) el cambio de semana de ese lunes. Las semanas siguientes siguen el orden desde ahí.
export async function setDietWeek(
  householdId: string,
  dietId: string,
  monday: string,
  week: RotationWeek | null,
): Promise<Result<null>> {
  // El tipo generado de week es number (no admite null), pero la RPC acepta null = quitar el cambio.
  const { error } = await supabase.rpc('set_diet_week', {
    hid: householdId,
    diet: dietId,
    from_monday: monday,
    week: week as number,
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}

// Guarda de una vez las opciones marcadas, el elegido de cada «o» y el café con leche (todo o nada).
export async function setDietChoices(
  householdId: string,
  dietId: string,
  input: DietChoicesInput,
): Promise<Result<null>> {
  const { options, items, drink } = input
  const { error } = await supabase.rpc('set_diet_choices', {
    hid: householdId,
    diet: dietId,
    options,
    items,
    drink: drink && {
      coffee_food_id: drink.coffeeFoodId,
      milk_food_id: drink.milkFoodId,
      milk_g: drink.milkGrams,
    },
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}

export type DayCopy = {
  meal: MealType
  fromWeek: RotationWeek
  fromWeekday: Weekday
  toWeek: RotationWeek
  toWeekday: Weekday
}

// Copia bloques de un día a otro de la misma dieta (bloques propios, todo o nada). Devuelve cuántos ha creado.
export async function copyDietDays(householdId: string, dietId: string, copies: DayCopy[]): Promise<Result<number>> {
  const { data, error } = await supabase.rpc('copy_diet_days', {
    hid: householdId,
    diet: dietId,
    copies: copies.map((copy) => ({
      meal: copy.meal,
      from_week: copy.fromWeek,
      from_weekday: copy.fromWeekday,
      to_week: copy.toWeek,
      to_weekday: copy.toWeekday,
    })),
  })
  if (error || data === null) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data, error: null }
}

// La leche y el café de la dieta más reciente en la que se eligieron (también «sin»), para proponerlos en otra.
export async function fetchLatestDrink(householdId: string): Promise<Result<LatestDrink | null>> {
  const { data, error } = await supabase
    .from('diets')
    .select(DRINK_COLUMNS)
    .eq('household_id', householdId)
    .eq('breakfast_drink_chosen', true)
    .order('starts_on', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) return failure(error.message)
  const row = data as unknown as DrinkRow | null
  return {
    data: row && {
      coffeeFoodId: row.breakfast_coffee_food_id,
      milkFoodId: row.breakfast_milk_food_id,
      milkGrams: row.breakfast_milk_g,
    },
    error: null,
  }
}

// Próximas (de la más cercana a la más lejana), la vigente y las anteriores (de la más reciente a la más antigua).
export function dietTimeline(diets: DietSummary[], today: string): TimelineEntry[] {
  const ascending = [...diets].sort((a, b) => a.startsOn.localeCompare(b.startsOn))
  const started = ascending.filter((diet) => diet.startsOn <= today)
  const currentId = started.at(-1)?.id

  const entries = ascending.map((diet, index): TimelineEntry => {
    const next = ascending[index + 1]
    let status: DietStatus = 'past'
    if (diet.startsOn > today) status = 'upcoming'
    else if (diet.id === currentId) status = 'current'
    return { diet, status, endsOn: next ? addDays(next.startsOn, -1) : null }
  })

  return [
    ...entries.filter((entry) => entry.status === 'upcoming'),
    ...entries.filter((entry) => entry.status === 'current'),
    ...entries.filter((entry) => entry.status === 'past').reverse(),
  ]
}

// La semana 1 empieza el lunes de la semana de starts_on; antes de eso, semana 1. Un cambio de semana
// (weekShifts) reinicia la cuenta desde su lunes; manda el último que ya ha empezado.
export function rotationWeekOn(
  diet: Pick<DietSummary, 'startsOn' | 'rotationWeeks' | 'weekShifts'>,
  date: string,
): RotationWeek {
  const monday = mondayOf(date)
  const shift = diet.weekShifts.findLast((candidate) => candidate.fromMonday <= monday)
  const from = shift ? shift.fromMonday : mondayOf(diet.startsOn)
  const offset = shift ? shift.week - 1 : 0
  const weeks = Math.max(0, Math.floor(daysBetween(from, date) / DAYS_PER_WEEK))
  return toRotationWeek(((offset + weeks) % diet.rotationWeeks) + 1) ?? 1
}

// El cambio de semana guardado para ese lunes exacto, si lo hay.
export const weekShiftAt = (diet: Pick<DietSummary, 'weekShifts'>, monday: string): WeekShift | null =>
  diet.weekShifts.find((shift) => shift.fromMonday === monday) ?? null

// Lo que se guarda al elegir una semana: la que tocaría sin el cambio de ese lunes es quitarlo (null), no guardar uno
// que no hace nada.
export function rotationShiftFor(
  diet: Pick<DietSummary, 'startsOn' | 'rotationWeeks' | 'weekShifts'>,
  monday: string,
  week: RotationWeek,
): RotationWeek | null {
  const natural = rotationWeekOn({ ...diet, weekShifts: diet.weekShifts.filter((shift) => shift.fromMonday !== monday) }, monday)
  return week === natural ? null : week
}

// «Tomate · a gusto», «Pan integral · 1 tostada», «Pavo · 40 g»; un plato, su nombre.
export function formatItem(item: DietItem): string {
  // Con papel, los gramos los calcula la app para cada persona: no es «a gusto».
  if (item.dishId || item.mainRole) return item.name
  if (item.amount === null) return `${item.name} · a gusto`
  return `${item.name} · ${formatNumber(item.amount)} ${item.unitName ?? 'g'}`
}

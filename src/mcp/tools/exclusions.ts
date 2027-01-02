import { buildDayView, type DayView } from '@/lib/dayView'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { Diet } from '@/lib/diets'
import type { FoodExclusion } from '@/lib/foodExclusions'
import { fetchFoodExclusions } from '@/lib/foodExclusionsData'
import { exclusionCheck, exclusionPreview, lowerFirst } from '@/lib/foodExclusionsView'
import { fetchFoods, type Food } from '@/lib/foods'
import { fetchDayData } from '@/lib/today'
import { dataOf, round, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { pick } from './shoppingWrite'

// «No lo como» del dueño del token (#476), con las reglas de la hoja de la app (`exclusionCheck`).

export type ListExclusions = (owner: Owner) => Promise<Array<{ alimento: string; sustituto: string | null }>>
export const listOwnExclusions: ListExclusions = async (owner) => {
  const own = dataOf(await fetchFoodExclusions(owner.householdId)).filter((item) => item.userId === owner.userId)
  if (own.length === 0) return []
  const foods = new Map(dataOf(await fetchFoods(owner.householdId)).map((food) => [food.id, food.name]))
  return own.map((item) => ({
    alimento: foods.get(item.foodId) ?? item.foodId,
    sustituto: item.substituteFoodId ? (foods.get(item.substituteFoodId) ?? item.substituteFoodId) : null,
  }))
}

export type ExclusionData = { view: DayView; diets: Diet[]; exclusions: FoodExclusion[] }
export type LoadExclusions = (householdId: string, date: string) => Promise<ExclusionData>
// Lo mismo que carga la app (`useExclusionData`).
const loadExclusions: LoadExclusions = async (householdId, date) => {
  const data = dataOf(await fetchDayData(householdId, date))
  return { view: buildDayView(data, date), diets: [...data.dietsById.values()], exclusions: data.exclusions ?? [] }
}

export type ExclusionInput = { alimento: string; sustituto?: string }
export type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
const fail = (motivo: string): Outcome => ({ hecho: false, motivo })

type Resolved = {
  data: ExclusionData
  food: Food
  substitute: Food | null
  previous: FoodExclusion | null
}

async function resolve(owner: Owner, input: ExclusionInput, today: string, load: LoadExclusions, removing: boolean) {
  const data = await load(owner.householdId, today)
  const own = data.exclusions.filter((item) => item.userId === owner.userId)
  const foods = [...data.view.catalog.foods.values()].filter((item) => !item.household)
  // Para quitar solo se busca entre lo que no come.
  const food = pick(removing ? foods.filter((item) => own.some((other) => other.foodId === item.id)) : foods, input.alimento, removing ? 'entre lo que no comes' : 'en el catálogo')
  if (typeof food === 'string') return food
  const previous = own.find((item) => item.foodId === food.id) ?? null
  if (removing) return { data, food, substitute: null, previous } satisfies Resolved

  let substitute: Food | null = null
  if (input.sustituto !== undefined) {
    const found = pick(foods, input.sustituto, 'en el catálogo para el sustituto')
    // Un sustituto que no está se crea antes, en otra llamada con su propio sí.
    if (typeof found === 'string') return `${found} Si no está, créalo antes con crear_alimento.`
    substitute = found
  }
  const check = exclusionCheck(data.diets, data.view.catalog, own, food.id, substitute?.id ?? null)
  if (check.standsFor) {
    const other = data.view.catalog.foods.get(check.standsFor.foodId)?.name ?? 'otro alimento'
    return `Ahora es lo que comes en lugar de ${lowerFirst(other)}. Cambia primero ese.`
  }
  if (substitute && !check.options.some((item) => item.id === substitute.id)) {
    return `«${substitute.name}» no puede ir en su lugar: es el mismo alimento o tampoco lo comes.`
  }
  if (check.use.isMain && !substitute) return `Es principal en algún plato: di qué comes en su lugar, o se quedan sin ${check.macroWord}.`
  if (check.lacksMacro && substitute) return `«${substitute.name}» no tiene ${check.macroWord} apuntada en su ficha: complétala antes.`
  return { data, food, substitute, previous } satisfies Resolved
}

const grams = (value: number | null) => (value === null ? null : round(value))

export async function previewExclusion(
  owner: Owner,
  input: ExclusionInput,
  today: string,
  load: LoadExclusions = loadExclusions,
) {
  const found = await resolve(owner, input, today, load, false)
  if (typeof found === 'string') return { se_puede: false, motivo: found }
  const { data, food, substitute } = found
  const dishes = exclusionPreview({
    view: data.view,
    userId: owner.userId,
    diets: data.diets,
    foodId: food.id,
    substituteFoodId: substitute?.id ?? null,
  })
  return {
    se_puede: true,
    alimento: food.name,
    sustituto: substitute?.name ?? null,
    platos: dishes.map((item) => ({
      plato: item.name,
      comida: MEAL_LABEL[item.meal],
      gramos_antes: grams(item.fromGrams),
      gramos_del_sustituto: grams(item.toGrams),
      diferencia_kcal: grams(item.kcalDiff),
    })),
  }
}

export async function setExclusion(
  owner: Owner,
  input: ExclusionInput & { accion: 'guardar' | 'quitar' },
  today: string,
  load: LoadExclusions = loadExclusions,
): Promise<Outcome> {
  const removing = input.accion === 'quitar'
  const found = await resolve(owner, input, today, load, removing)
  if (typeof found === 'string') return fail(found)
  const { data, food, substitute, previous } = found
  if (!removing && previous && previous.substituteFoodId === (substitute?.id ?? null)) {
    return fail(`Ya está así: no comes ${lowerFirst(food.name)}${substitute ? `, y va ${lowerFirst(substitute.name)}` : ''}.`)
  }
  const { error } = await writeRpc('mcp_set_exclusion', {
    person: owner.userId,
    hid: owner.householdId,
    food: food.id,
    substitute: substitute?.id ?? null,
    removing,
  })
  if (error) {
    console.error('mcp', { tool: 'no_lo_como', reason: error.message })
    return fail('No se ha podido guardar.')
  }
  const name = (id: string | null) => (id ? (data.view.catalog.foods.get(id)?.name ?? id) : null)
  return {
    hecho: true,
    detalle: {
      alimento: food.name,
      ahora: removing ? 'vuelves a comerlo' : { sustituto: substitute?.name ?? null },
      // Para deshacer: «quitar» si no había nada; si no, «guardar» con ese sustituto.
      antes: previous ? { sustituto: name(previous.substituteFoodId) } : null,
    },
  }
}

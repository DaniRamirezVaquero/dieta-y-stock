import { fetchDishes, type Dish } from '@/lib/dishes'
import { fetchDiet, fetchDiets, dietTimeline, type Diet, type DietItem, type DietOption } from '@/lib/diets'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { fetchFoods, type Food } from '@/lib/foods'
import { dataOf, round, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { resyncPlan, RESYNC_NOTE, type Resync } from './planResync'
import { pick } from './shoppingWrite'

// Sustituir un alimento por otro en la dieta vigente (issue 475). Solo nombres de comidas: sin gramos ni macros de la
// otra persona. La app cambia todas las dietas; aquí, a propósito, solo la vigente.

type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
const fail = (motivo: string): Outcome => ({ hecho: false, motivo })

export type SwapData = { foods: Food[]; dishes: Dish[]; current: Diet | null; others: Diet[] }
export type LoadSwap = (householdId: string, today: string) => Promise<SwapData>

const load: LoadSwap = async (householdId, today) => {
  const [foods, dishes, diets] = await Promise.all([
    fetchFoods(householdId, { withHousehold: true }),
    fetchDishes(householdId),
    fetchDiets(householdId),
  ])
  const timeline = dietTimeline(dataOf(diets), today)
  const currentId = timeline.find((entry) => entry.status === 'current')?.diet.id
  const details = await Promise.all(timeline.map((entry) => fetchDiet(entry.diet.id)))
  const all = details.flatMap((detail) => dataOf(detail) ?? [])
  return {
    foods: dataOf(foods),
    dishes: dataOf(dishes),
    current: all.find((diet) => diet.id === currentId) ?? null,
    others: all.filter((diet) => diet.id !== currentId),
  }
}

const itemsOf = (option: DietOption): DietItem[] => [...option.items, ...option.itemGroups.flatMap((group) => group.alternatives)]
const optionsOf = (diet: Diet) => diet.slots.flatMap((slot) => slot.allOptions.map((option) => ({ meal: slot.meal, option })))
const dishesOf = (diet: Diet) => new Set(optionsOf(diet).flatMap(({ option }) => itemsOf(option).flatMap((item) => item.dishId ?? [])))

type Problem = { problem: string }

function foodsFor(data: SwapData, from: string, to: string): { from: Food; to: Food } | Problem {
  const catalog = data.foods.filter((food) => !food.household)
  const a = pick(catalog, from, 'en el catálogo')
  if (typeof a === 'string') return { problem: a }
  const b = pick(catalog, to, 'en el catálogo')
  if (typeof b === 'string') return { problem: b }
  if (a.id === b.id) return { problem: 'Es el mismo alimento.' }
  return { from: a, to: b }
}

const per100 = (food: Food) => ({
  alimento: food.name,
  kcal: round(food.kcal),
  proteina_g: round(food.protein, 1),
  hidratos_g: round(food.carbs, 1),
  grasa_g: round(food.fat, 1),
})

export function previewSwap(data: SwapData, fromName: string, toName: string): Outcome {
  if (!data.current) return fail('No hay ninguna dieta vigente.')
  const found = foodsFor(data, fromName, toName)
  if ('problem' in found) return fail(found.problem)
  const { from, to } = found
  const diet = data.current
  const used = dishesOf(diet)
  const dishes = data.dishes.filter((dish) => used.has(dish.id) && dish.ingredients.some((ingredient) => ingredient.foodId === from.id))
  const dishIds = new Set(dishes.map((dish) => dish.id))
  const blocked = dishes.filter((dish) => dish.ingredients.some((ingredient) => ingredient.foodId === to.id))
  const meals = new Map<string, Set<string>>()
  const own = new Set<string>()
  for (const { meal, option } of optionsOf(diet)) {
    const touched = itemsOf(option).some((item) => item.foodId === from.id || (item.dishId !== null && dishIds.has(item.dishId)))
    if (!touched) continue
    const names = meals.get(MEAL_LABEL[meal]) ?? new Set<string>()
    meals.set(MEAL_LABEL[meal], names.add(option.name))
    // Las propias cambian si el alimento va suelto (si está en un plato, cambia el plato).
    if (option.own && option.ownOptionId && itemsOf(option).some((item) => item.foodId === from.id)) own.add(option.name)
  }
  const drink = diet.breakfastDrink
  const inDrink = drink.coffeeFoodId === from.id || drink.milkFoodId === from.id
  if (meals.size === 0 && !inDrink) return fail(`La dieta vigente no lleva «${from.name}»: no hay nada que cambiar.`)
  const elsewhere = new Set(data.others.flatMap((other) => [...dishesOf(other)]))
  return {
    hecho: true,
    detalle: {
      dieta: { id: diet.id, nombre: diet.name },
      comidas: [...meals].map(([comida, opciones]) => ({ comida, opciones: [...opciones] })),
      ...(inDrink ? { cafe_con_leche: true } : {}),
      platos: dishes.map((dish) => ({ plato: dish.name, tambien_en_otras_dietas: elsewhere.has(dish.id) })),
      opciones_propias: [...own],
      por_100g: { antes: per100(from), ahora: per100(to) },
      ...(blocked.length > 0
        ? { bloqueado: `Ya llevan «${to.name}»: ${blocked.map((dish) => dish.name).join(', ')}. Así no se puede cambiar.` }
        : {}),
      aviso:
        'Los platos y opciones propias son de la casa: cambian para todas las personas. No siempre hay vuelta atrás: si el nuevo ya estaba, sustituir al revés cambiaría también lo que ya lo llevaba.',
    },
  }
}

export async function readSwap(owner: Owner, input: { de: string; por: string }, today: string, loadData: LoadSwap = load) {
  return previewSwap(await loadData(owner.householdId, today), input.de, input.por)
}

const REASONS: Record<string, string> = {
  diet_changed: 'La dieta vigente ha cambiado: vuelve a previsualizar.',
  food_in_dish: 'Un plato ya lleva el alimento nuevo: no se puede juntar sin decidir la cantidad.',
  nothing_to_change: 'No hay nada que cambiar en la dieta vigente.',
  not_found: 'Alguno de los dos alimentos no vale.',
  not_member: 'La persona del token no es de esta casa.',
}

export async function replaceInDiet(
  owner: Owner,
  input: { de: string; por: string; dieta: string },
  today: string,
  deps: { load?: LoadSwap; resync?: Resync; now?: Date } = {},
): Promise<Outcome> {
  const data = await (deps.load ?? load)(owner.householdId, today)
  const preview = previewSwap(data, input.de, input.por)
  if (!preview.hecho) return preview
  const detail = preview.detalle as { dieta: { id: string }; bloqueado?: string }
  if (detail.dieta.id !== input.dieta) return fail(REASONS.diet_changed)
  if (detail.bloqueado) return fail(detail.bloqueado)
  const found = foodsFor(data, input.de, input.por) as { from: Food; to: Food }
  const { data: changed, error } = await writeRpc('mcp_replace_in_diet', {
    person: owner.userId,
    hid: owner.householdId,
    diet: input.dieta,
    from_food: found.from.id,
    to_food: found.to.id,
  })
  if (error) {
    console.error('mcp', { tool: 'sustituir_en_dieta', reason: error.message })
    const known = Object.keys(REASONS).find((key) => error.message.includes(key))
    return fail(known ? REASONS[known] : 'No se ha podido guardar.')
  }
  const synced = await (deps.resync ?? resyncPlan)(owner, deps.now ?? new Date())
  return {
    hecho: true,
    detalle: {
      antes: found.from.name,
      ahora: found.to.name,
      cambios: changed as unknown as number,
      comidas: (preview.detalle as { comidas: unknown }).comidas,
      ...(synced ? {} : { aviso: RESYNC_NOTE }),
    },
  }
}

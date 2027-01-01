import { addDays } from '@/lib/dates'
import { buildDayMenu, personMenu, plannedOption, type MenuEntry } from '@/lib/dayMenu'
import { fixedLines, type Catalog } from '@/lib/dayPortions'
import type { MealType } from '@/lib/dietLabels'
import type { FoodNeed } from '@/lib/shoppingNeeds'
import type { Diet, DietSummary } from '@/lib/diets'
import { dishOf, personalEntry } from '@/lib/foodExclusions'
import { personExclusions } from '@/lib/foodExclusionsDay'
import type { DayData } from '@/lib/today'
import { isMainRole } from '@/lib/dishes'
import { optionHasDish, type CookingBatch, type PlanRecords } from '@/lib/planResolve'

// Días por delante de hoy cuyas comidas se suben al servidor (hoy … hoy + 7).
export const NEEDS_HORIZON_DAYS = 7

// Lo que lleva una comida y quién la come. El servidor lo cruza con el stock del momento del envío.
export type MealNeed = {
  date: string
  meal: MealType
  foodIds: string[]
  dishIds: string[]
  dinerIds: string[]
  foodGrams: Record<string, number>
  // Nombre de la opción que se come (issue 286): identifica el paquete cuando el alimento va suelto, sin plato.
  // No se sube al servidor; al leer lo subido se le pone desde el último cálculo de esta sesión (`mealNeedsSync`),
  // y si ese cálculo aún no ha corrido viene sin él.
  optionName?: string | null
  // Quién tiene el batido en esta comida. Solo se rellena al subirla (mealNeedsShake.ts).
  shakeUserIds?: string[]
}

// Reparte los usos de computeNeeds (fecha, comida, gramos) en las comidas de `needs`: cada uso va a su fecha y comida si
// esa comida lleva el alimento; si es de una tanda, a la comida de la tanda en que se cocina (la de date === cookOn),
// que es la que lleva los ingredientes. Lo demás se descarta. Gramos redondeados hacia arriba a entero.
export function withFoodGrams(
  needs: MealNeed[],
  foodNeeds: ReadonlyMap<string, Pick<FoodNeed, 'uses'>>,
  batches: CookingBatch[],
): MealNeed[] {
  const carries = (meal: MealNeed, date: string, type: MealType, foodId: string) =>
    meal.date === date && meal.meal === type && meal.foodIds.includes(foodId)
  const cookingMeal = (date: string, type: MealType) => {
    const batch = batches.find((item) => item.meals.some((meal) => meal.date === date && meal.meal === type))
    if (!batch) return undefined
    return batch.meals.find((meal) => meal.date === batch.cookOn) ?? null
  }
  const amounts = needs.map(() => new Map<string, number>())
  for (const [foodId, need] of foodNeeds) {
    for (const use of need.uses) {
      const cook = use.added ? undefined : cookingMeal(use.date, use.meal)
      if (cook === null) continue
      const target = cook ?? { date: use.date, meal: use.meal }
      const index = needs.findIndex((meal) => carries(meal, target.date, target.meal, foodId))
      if (index >= 0) amounts[index].set(foodId, (amounts[index].get(foodId) ?? 0) + use.grams)
    }
  }
  return needs.map((meal, index) => ({
    ...meal,
    foodGrams: Object.fromEntries([...amounts[index]].map(([foodId, grams]) => [foodId, Math.ceil(grams)])),
  }))
}

export const horizonDates = (today: string): string[] =>
  Array.from({ length: NEEDS_HORIZON_DAYS + 1 }, (_, index) => addDays(today, index))

// Alimentos que se comen en esa comida: las principales de sus platos y lo fijo que no es un básico.
function eatenFoodIds(entry: MenuEntry, catalog: Catalog, potsOut: ReadonlySet<string> = new Set()): Set<string> {
  const ids = new Set<string>()
  for (const item of entry.option?.items ?? []) {
    if (item.mainRole && item.foodId) ids.add(item.foodId)
    const dish = item.dishId === null ? undefined : dishOf(entry, catalog, item.dishId)
    for (const ingredient of dish?.ingredients ?? []) if (isMainRole(ingredient.role)) ids.add(ingredient.foodId)
  }
  for (const line of fixedLines(entry, catalog)) {
    if (!line.isStaple && !(line.basis === 'batch' && line.dishId !== null && potsOut.has(line.dishId))) ids.add(line.foodId)
  }
  return ids
}

// Los que se cruzan con envases (abiertos, congelar): sin los de «hay / no hay», aunque el ticket les haya dejado
// alguno. A meal_needs sí suben, porque «Falta para mañana» mira si hay.
export function mealFoodIds(entry: MenuEntry, catalog: Catalog): Set<string> {
  return new Set([...eatenFoodIds(entry, catalog)].filter((foodId) => catalog.foods.get(foodId)?.stockMode !== 'presence'))
}

type MealNeedsInput = {
  dates: string[]
  dietsById: Map<string, Diet>
  diets: DietSummary[]
  plan: PlanRecords
  catalog: Catalog
  memberIds: string[]
  // Lo añadido a una comida también se avisa si falta.
  additions?: ReadonlyArray<{ date: string; meal: MealType; userId: string; foodId: string }>
  // Lo que cada persona no come (issue 244); `members` son los de la casa.
  exclusions?: DayData['exclusions']
  members?: DayData['members']
  // Lo ya apuntado: quien ha comido no pide nada mientras a otra persona aún le falte esa comida.
  confirmations?: DayData['confirmations']
}

const sorted = (ids: Iterable<string>): string[] => [...new Set(ids)].sort()

// Las comidas de las fechas dadas con lo que llevan, sin las libres ni las que nadie come en casa.
export function mealNeedsFor({ dates, dietsById, diets, plan, catalog, memberIds, additions = [], exclusions, members = [], confirmations = [] }: MealNeedsInput): MealNeed[] {
  return dates.flatMap((date) => {
    const menu = buildDayMenu(dietsById, diets, date, plannedOption(plan.choices, date))
    const exclusionsOf = personExclusions({ members, plan, exclusions, diets, dietsById }, menu, date, catalog)
    return menu.flatMap((entry): MealNeed[] => {
      if (entry.isFree) return []
      const dinerIds = memberIds.filter(
        (userId) => !plan.away.some((away) => away.date === date && away.meal === entry.meal && away.userId === userId),
      )
      if (dinerIds.length === 0) return []
      // Con la comida apuntada del todo el servidor ya la ignora; a medias, solo cuenta lo de quien falta.
      const logs = confirmations.find((item) => item.date === date && item.meal === entry.meal)?.logs ?? []
      const waiting = dinerIds.filter((userId) => !logs.some((log) => log.userId === userId))
      const eaters = waiting.length > 0 ? waiting : dinerIds

      // Las opciones que de verdad se comen: la de la casa o la propia de cada comensal.
      const entriesOf = (userIds: string[]) =>
        userIds.flatMap((userId) => {
          const own = personMenu([entry], plan.personChoices, date, userId, dietsById)[0]
          return own.option ? [personalEntry(own, exclusionsOf(userId), catalog)] : []
        })
      const entries = entriesOf(dinerIds)
      // La olla que ya ha sacado quien comió de ella tampoco se pide para quien falta.
      const potsOut = new Set(
        entriesOf(logs.filter((log) => log.fromPot).map((log) => log.userId)).flatMap((own) =>
          (own.option?.items ?? []).flatMap((item) => (item.dishId === null ? [] : [item.dishId])),
        ),
      )

      // En una tanda cocinada antes se come del plato preparado: solo se necesitan sus platos, no los ingredientes.
      // Quien come otra opción sin ese plato sí necesita los suyos.
      const batch = plan.batches.find(
        (item) => item.cookOn < date && item.meals.some((meal) => meal.date === date && meal.meal === entry.meal),
      )
      const fromBatch = (own: MenuEntry) =>
        batch !== undefined && (own.option?.id === entry.option?.id || optionHasDish(own.option, batch.dishId))
      const added = additions.filter((item) => item.date === date && item.meal === entry.meal && eaters.includes(item.userId))
      const foodIds = sorted([
        ...entriesOf(eaters).flatMap((own) => (fromBatch(own) ? [] : [...eatenFoodIds(own, catalog, potsOut)])),
        ...added.map((item) => item.foodId),
      ])
      const dishIds = sorted(
        entries.flatMap((own) => (own.option?.items ?? []).flatMap((item) => (item.dishId === null ? [] : [item.dishId]))),
      )
      if (foodIds.length === 0 && dishIds.length === 0) return []
      const optionNames = [...new Set(entries.flatMap((own) => (own.option?.name.trim() ? [own.option.name] : [])))]
      return [
        {
          date,
          meal: entry.meal,
          foodIds,
          dishIds,
          dinerIds: sorted(dinerIds),
          foodGrams: {},
          optionName: optionNames.length > 0 ? optionNames.join(' + ') : null,
        },
      ]
    })
  })
}

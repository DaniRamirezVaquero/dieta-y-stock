import { LOAD_FAILED } from '@/lib/catalogErrors'
import { addDays, todayISO } from '@/lib/dates'
import { fetchDietsWithDetail } from '@/lib/dietLoad'
import type { Diet, DietSummary } from '@/lib/diets'
import { fetchDishes } from '@/lib/dishes'
import { fetchFoods } from '@/lib/foods'
import { fetchMembers } from '@/lib/household'
import { fetchMealConfirmations, type MealConfirmation } from '@/lib/mealLogs'
import { fetchManualAway, fetchPlanRecords, type PersonChoiceChange } from '@/lib/plan'
import { sameAway } from '@/lib/planAway'
import { MIN_BATCH_MEALS, type BatchDish, type ChoiceChange } from '@/lib/planBatches'
import {
  relevantDietIds,
  resolveWeek,
  type BatchMeal,
  type PlanAway,
  type PlanDay,
  type PlanRecords,
} from '@/lib/planResolve'
import { failure, type Result } from '@/lib/result'

export type PlanPerson = { userId: string; name: string; person: 1 | 2 }
export type PlanWeek = {
  monday: string
  days: PlanDay[]
  diets: Diet[] // las relevantes, para el subtítulo
  // Todas las de la casa: de ahí salen «Dieta actual» y la última dieta. Ausente = las relevantes.
  summaries?: DietSummary[]
  // Lo confirmado de la semana y los nombres de los alimentos de «otra cosa».
  confirmations?: MealConfirmation[]
  foodNames?: Map<string, string>
  records: PlanRecords
  // Lo marcado fuera a mano, también de otras semanas (para los tramos). Ausente = no se sabe.
  manualAway?: PlanAway[]
  people: PlanPerson[]
  dishes: Map<string, BatchDish>
  // Cuándo empieza la primera dieta posterior a esta semana (null = no hay ninguna). Ausente = no se sabe.
  nextDietStart?: string | null
}

// Recalcula la semana con otros registros sin volver a la red (guardado optimista).
export const withRecords = (week: PlanWeek, records: PlanRecords): PlanWeek => ({
  ...week,
  records,
  days: resolveWeek(week.monday, week.diets, records),
})

const sameMeal = (a: BatchMeal, b: BatchMeal) => a.date === b.date && a.meal === b.meal

// Lo que hará save_plan en la base de datos, aplicado en local: las elecciones, las comidas que salen de su
// tanda y las tandas que se quedan con menos de dos comidas.
export function applyChoiceChanges(records: PlanRecords, changes: ChoiceChange[], dropped: BatchMeal[]): PlanRecords {
  const kept = records.choices.filter((choice) => !changes.some((change) => sameMeal(change, choice)))
  const added = changes.flatMap((change) =>
    change.optionId === null
      ? []
      : [{ date: change.date, meal: change.meal, optionId: change.optionId, ...(change.fromDate ? { fromDate: change.fromDate } : {}) }],
  )
  const batches = records.batches
    .map((batch) => ({ ...batch, meals: batch.meals.filter((meal) => !dropped.some((gone) => sameMeal(gone, meal))) }))
    .filter((batch) => batch.meals.length >= MIN_BATCH_MEALS)
  return { ...records, choices: [...kept, ...added], batches }
}

// Lo que hará set_person_choices, aplicado en local.
export function applyPersonChoices(records: PlanRecords, changes: PersonChoiceChange[]): PlanRecords {
  const kept = records.personChoices.filter(
    (choice) => !changes.some((change) => sameMeal(change, choice) && change.userId === choice.userId),
  )
  const added = changes.flatMap(({ date, meal, userId, optionId, fromDate }) =>
    optionId === null ? [] : [{ date, meal, userId, optionId, ...(fromDate ? { fromDate } : {}) }],
  )
  return { ...records, personChoices: [...kept, ...added] }
}

export function applyAway(records: PlanRecords, entry: PlanAway, away: boolean): PlanRecords {
  const others = records.away.filter(
    (current) => !(sameMeal(current, entry) && current.userId === entry.userId),
  )
  return { ...records, away: away ? [...others, entry] : others }
}

// Quita o repone ausencias marcadas a mano sin volver a la red. Lo que además cubre una regla semanal sigue fuera.
export function applyManualAway(week: PlanWeek, entries: PlanAway[], present: boolean): PlanWeek {
  const listed = (list: PlanAway[], entry: PlanAway) => list.some((other) => sameAway(other, entry))
  const manual = (week.manualAway ?? []).filter((entry) => !listed(entries, entry))
  const covered = week.records.ruleAway ?? []
  const away = week.records.away.filter((entry) => !listed(entries, entry) || (!present && listed(covered, entry)))
  return {
    ...withRecords(week, { ...week.records, away: present ? [...away, ...entries] : away }),
    manualAway: present ? [...manual, ...entries] : manual,
  }
}

// Deshace un guardado fallido solo en esa comida: sus elecciones, sus ausencias y su tanda vuelven a como estaban en
// `previous`; el resto de `current` (cambios hechos mientras tanto) no se toca.
export function restoreMeal(current: PlanRecords, previous: PlanRecords, target: BatchMeal): PlanRecords {
  const without = <T extends BatchMeal>(entries: T[]) => entries.filter((entry) => !sameMeal(entry, target))
  const only = <T extends BatchMeal>(entries: T[]) => entries.filter((entry) => sameMeal(entry, target))

  const wasIn = previous.batches.find((batch) => batch.meals.some((meal) => sameMeal(meal, target)))
  let batches = current.batches
  if (wasIn) {
    const stillThere = batches.find((batch) => batch.id === wasIn.id)
    if (stillThere) {
      const hasIt = stillThere.meals.some((meal) => sameMeal(meal, target))
      batches = hasIt
        ? batches
        : batches.map((batch) => (batch === stillThere ? { ...batch, meals: [...batch.meals, target] } : batch))
    } else {
      // El guardado deshizo la tanda: vuelve con las comidas que no ha tomado otra tanda mientras tanto.
      const inAnother = (meal: BatchMeal) => batches.some((batch) => batch.meals.some((taken) => sameMeal(taken, meal)))
      batches = [...batches, { ...wasIn, meals: wasIn.meals.filter((meal) => !inAnother(meal)) }]
    }
  }
  return {
    ...current,
    choices: [...without(current.choices), ...only(previous.choices)],
    personChoices: [...without(current.personChoices), ...only(previous.personChoices)],
    away: [...without(current.away), ...only(previous.away)],
    batches,
  }
}

// Cuántos días atrás se mira para saber cuándo empezó un tramo ya en marcha.
const AWAY_LOOKBACK_DAYS = 60

export async function loadPlanWeek(householdId: string, monday: string): Promise<Result<PlanWeek>> {
  const [summaries, records, members, dishes, confirmations, manualAway] = await Promise.all([
    fetchDietsWithDetail(householdId, (all) => relevantDietIds(all, monday)),
    fetchPlanRecords(householdId, monday),
    fetchMembers(householdId),
    fetchDishes(householdId),
    fetchMealConfirmations(householdId, monday, addDays(monday, 6)),
    fetchManualAway(householdId, addDays(todayISO(), -AWAY_LOOKBACK_DAYS)),
  ])
  if (summaries.error || records.error || members.error || dishes.error || confirmations.error || manualAway.error) return failure(LOAD_FAILED)

  const diets = summaries.data.details
  if (!diets) return failure(LOAD_FAILED)

  const sunday = addDays(monday, 6)
  const nextDietStart =
    summaries.data.diets.map((summary) => summary.startsOn).filter((startsOn) => startsOn > sunday).sort()[0] ?? null

  // El catálogo solo hace falta para nombrar lo comido en vez del plan; sin él se dice «otra cosa».
  const ateOtherFood = confirmations.data.some((item) =>
    item.logs.some((log) => log.detail?.other.some((other) => other.kind === 'food')),
  )
  const foods = ateOtherFood ? (await fetchFoods(householdId)).data : null

  return {
    data: {
      monday,
      summaries: summaries.data.diets,
      confirmations: confirmations.data,
      foodNames: new Map((foods ?? []).map((food) => [food.id, food.name])),
      nextDietStart,
      diets,
      records: records.data,
      manualAway: manualAway.data,
      days: resolveWeek(monday, diets, records.data),
      people: members.data.map((member) => ({
        userId: member.userId,
        name: member.displayName,
        person: member.color === 'p2' ? 2 : 1,
      })),
      dishes: new Map(
        dishes.data.map((dish) => [
          dish.id,
          { id: dish.id, name: dish.name, batchFriendly: dish.batchFriendly, fridgeDays: dish.fridgeDays },
        ]),
      ),
    },
    error: null,
  }
}

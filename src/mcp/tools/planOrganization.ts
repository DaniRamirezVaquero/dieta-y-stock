import { addDays, mondayOf } from '@/lib/dates'
import { dietIdsForDay } from '@/lib/dayMenu'
import { fetchDietsWithDetail } from '@/lib/dietLoad'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { Diet } from '@/lib/diets'
import { awayRuns, plannedMealsOn, runOn } from '@/lib/planAway'
import { ruleSummary } from '@/lib/planAwayRules'
import { dietsWithPlanRecords, eligibleDiets } from '@/lib/dietWeekImpact'
import { rotationWeekOn } from '@/lib/diets'
import { batchSummary, cookDaysFor, proposeBatches } from '@/lib/planBatches'
import type { BatchMeal } from '@/lib/planResolve'
import type { PlanWeek } from '@/lib/planWeek'
import { loadWeek, type LoadWeek } from './planWeekData'
import { listOwnExclusions, type ListExclusions } from './exclusions'
import { dataOf, type Owner } from '../shared'
import { loadAway, MEAL_NAME, whoOf, type LoadAway } from './planAwayData'

// Lo que hay organizado en «Plan» una semana (#476): ausencias, reglas semanales, tandas, semana de la rotación y lo que
// no come el dueño del token.

const weekDates = (monday: string) => Array.from({ length: 7 }, (_, index) => addDays(monday, index))

export type LoadDiets = (householdId: string, dates: string[]) => Promise<Diet[]>
const loadDiets: LoadDiets = async (householdId, dates) => {
  const loaded = dataOf(
    await fetchDietsWithDetail(householdId, (all) => [...new Set(dates.flatMap((date) => dietIdsForDay(all, date)))]),
  )
  return loaded.details ?? []
}

export async function readPlanOrganization(
  owner: Owner,
  input: { semana?: string },
  today: string,
  load: LoadAway = loadAway,
  diets: LoadDiets = loadDiets,
  loadPlan: LoadWeek = loadWeek,
  exclusions: ListExclusions = listOwnExclusions,
) {
  const monday = mondayOf(input.semana ?? today)
  const dates = weekDates(monday)
  const sunday = dates[6]
  const [data, active, week] = await Promise.all([
    load(owner.householdId, monday, sunday),
    diets(owner.householdId, dates),
    loadPlan(owner.householdId, monday),
  ])
  const person = (userId: string) => ({
    quien: whoOf(owner, userId),
    nombre: data.members.find((member) => member.userId === userId)?.displayName,
  })
  const runs = awayRuns(data.manual, (date) => plannedMealsOn(active, date))
  return {
    semana: { desde: monday, hasta: sunday },
    ausencias_marcadas: {
      tramos: runs
        .filter((run) => run.from <= sunday && run.to >= monday)
        .map((run) => ({ ...person(run.userId), desde: run.from, hasta: run.to })),
      comidas_sueltas: data.manual
        .filter((entry) => dates.includes(entry.date) && !runOn(runs, entry.userId, entry.date))
        .map((entry) => ({ ...person(entry.userId), fecha: entry.date, comida: MEAL_LABEL[entry.meal] })),
    },
    reglas_semanales: data.rules
      .filter((rule) => rule.endsOn === null || rule.endsOn >= today)
      .map((rule) => ({
        id: rule.id,
        ...person(rule.userId),
        resumen: ruleSummary(rule),
        dias_semana: rule.weekdays,
        desde: rule.startsOn,
        hasta: rule.endsOn,
      })),
    ...batchesOf(week, today),
    // Solo lo del dueño del token.
    no_como: (await exclusions(owner)).map((item) => ({ alimento: item.alimento, sustituto: item.sustituto })),
    semana_de_la_dieta: eligibleDiets(week.diets, monday).map((diet) => ({
      dieta: diet.name,
      semana: rotationWeekOn(diet, monday),
      semanas: diet.rotationWeeks,
      cambiada: diet.weekShifts.some((shift) => shift.fromMonday === monday),
      // Si tiene elecciones o tandas, al cambiarla dejan de verse (volver al orden normal las recupera).
      tiene_elecciones_o_tandas: dietsWithPlanRecords(week.days).includes(diet.id),
    })),
  }
}

function batchesOf(week: PlanWeek, today: string) {
  const people = week.people.length
  const meal = (item: BatchMeal) => ({ fecha: item.date, comida: MEAL_NAME[item.meal] })
  return {
    tandas: week.records.batches.flatMap((batch) => {
      const dish = week.dishes.get(batch.dishId)
      if (!dish) return []
      const summary = batchSummary(batch, week.days, dish, people)
      return [
        {
          id: batch.id,
          plato: dish.name,
          dia_cocinar: batch.cookOn,
          comidas: batch.meals.map(meal),
          raciones: summary.servings,
          cambio_el_plan: summary.isStale,
        },
      ]
    }),
    tandas_que_se_pueden_preparar: proposeBatches(week.days, week.dishes, people, today).map((proposal) => ({
      plato: proposal.dish.name,
      comidas: proposal.meals.map(meal),
      dias_de_cocinar: cookDaysFor(proposal.meals, proposal.cookOn, today).options,
    })),
  }
}

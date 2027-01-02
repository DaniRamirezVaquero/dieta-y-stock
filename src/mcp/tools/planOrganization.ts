import { addDays, mondayOf } from '@/lib/dates'
import { dietIdsForDay } from '@/lib/dayMenu'
import { fetchDietsWithDetail } from '@/lib/dietLoad'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { Diet } from '@/lib/diets'
import { awayRuns, plannedMealsOn, runOn } from '@/lib/planAway'
import { ruleSummary } from '@/lib/planAwayRules'
import { dataOf, type Owner } from '../shared'
import { loadAway, whoOf, type LoadAway } from './planAwayData'

// Lo que hay organizado en «Plan» una semana (#476): de momento, las ausencias y las reglas semanales.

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
) {
  const monday = mondayOf(input.semana ?? today)
  const dates = weekDates(monday)
  const sunday = dates[6]
  const [data, active] = await Promise.all([load(owner.householdId, monday, sunday), diets(owner.householdId, dates)])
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
  }
}

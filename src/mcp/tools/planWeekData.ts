import { loadPlanWeek, type PlanWeek } from '@/lib/planWeek'
import type { PlannedMeal } from '@/lib/planResolve'
import { isConfirmedByAll } from '@/lib/planDone'
import { dataOf } from '../shared'

// La semana de «Plan», la misma que pinta la app.
export type LoadWeek = (householdId: string, monday: string) => Promise<PlanWeek>
export const loadWeek: LoadWeek = async (householdId, monday) => dataOf(await loadPlanWeek(householdId, monday))

// Comida ya hecha: confirmada por todos los que comen en casa (no se reescribe).
export const isDone = (week: PlanWeek) => (meal: PlannedMeal) =>
  isConfirmedByAll(meal, week.people.map((person) => person.userId), week.confirmations ?? [])

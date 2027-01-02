import { fetchMembers, type Member } from '@/lib/household'
import { fetchMealConfirmations, type MealConfirmation } from '@/lib/mealLogs'
import { fetchAwayRules, fetchManualAway, fetchPlanRange } from '@/lib/plan'
import type { AwayRule } from '@/lib/planAwayRules'
import type { PlanAway } from '@/lib/planResolve'
import type { MealType } from '@/lib/dietLabels'
import { dataOf, type Owner } from '../shared'

export type AwayData = {
  members: Member[]
  // Marcadas a mano desde `from` (sin tope).
  manual: PlanAway[]
  // Fuera de verdad entre `from` y `to`: a mano o por regla, menos los días anulados.
  away: PlanAway[]
  rules: AwayRule[]
  confirmations: MealConfirmation[]
}
export type LoadAway = (householdId: string, from: string, to: string) => Promise<AwayData>

export const loadAway: LoadAway = async (householdId, from, to) => {
  const [members, manual, range, rules, confirmations] = await Promise.all([
    fetchMembers(householdId),
    fetchManualAway(householdId, from),
    fetchPlanRange(householdId, from, to),
    fetchAwayRules(householdId),
    fetchMealConfirmations(householdId, from, to),
  ])
  return {
    members: dataOf(members),
    manual: dataOf(manual),
    away: dataOf(range).away,
    rules: dataOf(rules),
    confirmations: dataOf(confirmations),
  }
}

// «yo» y «otra»: así se nombra a las personas en las respuestas del MCP.
export const whoOf = (owner: Owner, userId: string): 'yo' | 'otra' => (userId === owner.userId ? 'yo' : 'otra')

export function membersFor(owner: Owner, members: Member[], who: 'yo' | 'otra' | 'casa'): Member[] | string {
  const mine = members.filter((member) => member.userId === owner.userId)
  const others = members.filter((member) => member.userId !== owner.userId)
  if (mine.length === 0) return 'La persona del token no es de esta casa.'
  if (who === 'yo') return mine
  if (who === 'casa') return members
  if (others.length === 1) return others
  return others.length === 0 ? 'No hay nadie más en la casa.' : 'Hay varias personas más en la casa: eso se hace en la app.'
}

// Los nombres de las comidas en la entrada y salida del MCP.
export const MEAL_NAME: Record<MealType, 'desayuno' | 'media_manana' | 'almuerzo' | 'merienda' | 'cena'> = {
  breakfast: 'desayuno',
  mid_morning: 'media_manana',
  lunch: 'almuerzo',
  snack: 'merienda',
  dinner: 'cena',
}

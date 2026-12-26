import { addAwayEntries, fetchAwayRules, removeAwayEntries } from '@/lib/plan'
import { ruleCovers } from '@/lib/planAwayRules'
import type { PlanAway } from '@/lib/planResolve'
import { removedAwayText } from './planText'

export const RESTORED_TEXT = 'Vuelve a como estaba.'

type Removal = { householdId: string; name: string; dates: string[]; entries: PlanAway[] }

// Quita esas ausencias marcadas a mano y dice qué ha pasado, contando lo que sigue fuera por una regla. Si las
// reglas no se pueden leer, el aviso solo se queda sin esa parte.
export async function removeAbsence({ householdId, name, dates, entries }: Removal) {
  const { error } = await removeAwayEntries(householdId, entries)
  if (error) return { error: error.message }
  const rules = (await fetchAwayRules(householdId)).data ?? []
  const kept = entries.filter((entry) =>
    rules.some((rule) => rule.userId === entry.userId && ruleCovers(rule, entry.date, entry.meal)),
  )
  return { error: null, text: removedAwayText(name, dates, kept) }
}

export const restoreAbsence = (householdId: string, entries: PlanAway[]) => addAwayEntries(householdId, entries)

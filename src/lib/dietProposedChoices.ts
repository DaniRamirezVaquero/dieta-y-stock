// «Guardar y dejar las opciones propuestas»: justo después de guardar la dieta, guarda también las opciones que
// «Elige tus opciones» propondría (como en la dieta anterior; lo nuevo, con la primera). Mismo cálculo que esa pantalla.
import { draftFromDiet, choicesInput, drinkProposal } from '@/lib/dietChoices'
import { matchPreviousDiet, proposedDraft } from '@/lib/dietChoicesMatch'
import { markChoicesConfirmed } from '@/lib/dietChoicesConfirmed'
import { fetchDiet, setDietChoices, type DietSummary, type LatestDrink } from '@/lib/diets'
import type { Food } from '@/lib/foods'

type Input = {
  householdId: string
  dietId: string
  // Las dietas de la casa antes de guardar esta.
  diets: DietSummary[]
  foods: Food[]
  latestDrink: LatestDrink | null
}

// true = guardadas. Si algo falla la dieta ya está guardada: quien llama lleva a «Elige tus opciones».
export async function saveProposedChoices({ householdId, dietId, diets, foods, latestDrink }: Input): Promise<boolean> {
  const fresh = await fetchDiet(dietId)
  if (!fresh.data) return false
  const diet = fresh.data
  const base = draftFromDiet(diet, drinkProposal(diet, foods, latestDrink))
  const reference = diets.find((candidate) => candidate.startsOn < diet.startsOn)
  const previous = reference ? (await fetchDiet(reference.id)).data : null
  const draft = proposedDraft(diet, matchPreviousDiet(diet, previous ?? null, base), base)
  if (!draft) return false
  const saved = await setDietChoices(householdId, dietId, choicesInput(diet, draft))
  if (saved.error) return false
  markChoicesConfirmed(dietId)
  return true
}

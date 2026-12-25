import { requireFreshData } from '@/lib/dataCache'
import { syncKcalProposal } from '@/lib/kcalProposalSync'
import { syncMealDefaults } from '@/lib/mealDefaultsSync'
import { syncMealNeeds } from '@/lib/mealNeedsSync'
import { failure, type Result } from '@/lib/result'

export const BACKGROUND_SYNC_FAILED = 'No se ha podido sincronizar.'

// Lo que la app calcula y deja en el servidor: avisos, comidas que se apuntan solas y propuesta de kcal. Van juntas para que
// compartan las lecturas (la caché une las iguales) y siempre con datos de ahora mismo. El fallo de una no para a las otras.
export async function syncBackground(householdId: string, today: string): Promise<Result<null>> {
  requireFreshData()
  const results = await Promise.allSettled([syncMealNeeds, syncMealDefaults, syncKcalProposal].map((sync) => sync(householdId, today)))
  const failed = results.some((result) => result.status === 'rejected' || result.value.error !== null)
  return failed ? failure(BACKGROUND_SYNC_FAILED) : { data: null, error: null }
}

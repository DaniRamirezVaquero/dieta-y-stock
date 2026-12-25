import { fetchDiet, fetchDiets, type Diet, type DietSummary } from '@/lib/diets'
import type { Result } from '@/lib/result'

// Las dietas y el detalle de las que hacen falta: el detalle se pide en cuanto se sabe cuáles son, sin esperar a lo demás
// que cargue la pantalla. `details` es null si falla alguno; una dieta borrada entre medias simplemente no aparece.
export async function fetchDietsWithDetail(
  householdId: string,
  idsOf: (diets: DietSummary[]) => string[],
): Promise<Result<{ diets: DietSummary[]; details: Diet[] | null }>> {
  const diets = await fetchDiets(householdId)
  if (diets.error) return diets
  const details = await Promise.all([...new Set(idsOf(diets.data))].map((id) => fetchDiet(id)))
  const loaded = details.some((detail) => detail.error) ? null : details.flatMap((detail) => detail.data ?? [])
  return { data: { diets: diets.data, details: loaded }, error: null }
}

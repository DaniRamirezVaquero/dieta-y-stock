// Deja en el servidor si la revisión propone un cambio de objetivo, para el aviso «Revisión de progreso lista» (issue 73 H).
// Usa la misma cuenta que la tarjeta de «Progreso».
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity } from '@/lib/activity'
import { addDays } from '@/lib/dates'
import { buildFoodReport } from '@/lib/foodProgress'
import { loadFoodRange } from '@/lib/foodProgressData'
import { buildKcalProposal, proposalPrecheck } from '@/lib/kcalProposal'
import { fetchMeasurements, fetchProfiles } from '@/lib/profiles'
import { buildProgressView } from '@/lib/progressView'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import { fetchTargetPeriods } from '@/lib/targetPeriods'
import { targetFor } from '@/lib/targets'

export const PROPOSAL_SYNC_FAILED = 'No se ha podido actualizar el aviso de la revisión.'

// null si no se puede saber (algo no ha cargado): entonces no se toca lo que haya.
async function hasProposal(householdId: string, userId: string, today: string): Promise<boolean | null> {
  const now = new Date(`${today}T12:00:00`)
  const [profiles, measurements, activity, allPeriods] = await Promise.all([
    fetchProfiles(householdId),
    fetchMeasurements(householdId, userId),
    fetchDailyActivity(householdId, addDays(today, -ACTIVITY_LOAD_DAYS)),
    fetchTargetPeriods(householdId),
  ])
  if (!profiles.data || !measurements.data) return null
  const profile = profiles.data.find((item) => item.userId === userId) ?? null
  const periods = (allPeriods.data ?? []).filter((period) => period.userId === userId)
  const status = targetFor(profile, measurements.data, now, activity.data, periods)
  const early = proposalPrecheck({ profile, measurements: measurements.data, periods, status, today })
  if (early) return false
  const range = await loadFoodRange(householdId, today, now)
  if (!range.data) return null
  const { days } = buildFoodReport({ ...range.data, activity: activity.data, userId, today, period: 'month', now })
  const { verdict } = buildProgressView(profile, measurements.data, activity.data, periods, today, now)
  const state = buildKcalProposal({ profile, measurements: measurements.data, periods, status, days, recomposition: verdict.kind === 'recomposition', today })
  return state.kind === 'ready'
}

export async function syncKcalProposal(householdId: string, today: string): Promise<Result<null>> {
  const { data } = await supabase.auth.getSession()
  const userId = data.session?.user.id
  if (!userId) return failure(PROPOSAL_SYNC_FAILED)
  const pending = await hasProposal(householdId, userId, today)
  if (pending === null) return failure(PROPOSAL_SYNC_FAILED)
  const table = supabase.from('progress_review_pending')
  // Si ya estaba apuntada se conserva su fecha: el aviso es uno por propuesta.
  const { error } = pending
    ? await table.upsert({ household_id: householdId, user_id: userId, proposed_on: today }, { onConflict: 'household_id,user_id', ignoreDuplicates: true })
    : await table.delete().eq('household_id', householdId).eq('user_id', userId)
  return error ? failure(PROPOSAL_SYNC_FAILED) : { data: null, error: null }
}

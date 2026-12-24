import { useEffect, useMemo, useState } from 'react'
import type { DailyActivity } from '@/lib/activity'
import { buildFoodReport } from '@/lib/foodProgress'
import { loadFoodRange } from '@/lib/foodProgressData'
import { buildKcalProposal, proposalPrecheck, type KcalProposal, type ProposalDay } from '@/lib/kcalProposal'
import type { RangeLoad } from '@/lib/mealRangeLoad'
import { saveKcalCorrection, saveProposalDeclined, type Measurement, type Profile } from '@/lib/profiles'
import { targetFor } from '@/lib/targets'
import type { TargetPeriod } from '@/lib/targetPeriods'

export type KcalProfileChange = Pick<Profile, 'kcalCorrection' | 'kcalCorrectionOn' | 'kcalProposalOn'>

type Input = {
  householdId: string
  userId: string
  profile: Profile | null
  measurements: Measurement[]
  periods: TargetPeriod[]
  activity: DailyActivity[] | null
  today: string
  recomposition: boolean
  // Sin permiso para decidir no se cargan las comidas.
  enabled: boolean
  // Las comidas ya cargadas (`loadFoodRange`); sin ellas las carga el propio hook.
  range?: RangeLoad
  onProfileChange?: (changes: KcalProfileChange) => void
}

type Loaded = { status: 'idle' } | { status: 'failed' } | { status: 'ready'; range: RangeLoad }

// La propuesta de kcal (fase 43 E) y sus dos respuestas: la usan la tarjeta de «Progreso» y el paso de «Cómo ha ido».
export function useKcalProposal({ householdId, userId, profile, measurements, periods, activity, today, recomposition, enabled, range: given, onProfileChange }: Input) {
  const [now] = useState(() => new Date(`${today}T12:00:00`))
  const status = useMemo(() => targetFor(profile, measurements, now, activity, periods), [profile, measurements, now, activity, periods])
  const early = useMemo(() => proposalPrecheck({ profile, measurements, periods, status, today }), [profile, measurements, periods, status, today])
  const [loaded, setLoaded] = useState<Loaded>({ status: 'idle' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const needsFood = enabled && early === null && !given

  useEffect(() => {
    if (!needsFood) return
    let active = true
    void loadFoodRange(householdId, today, now).then((result) => {
      if (active) setLoaded(result.error ? { status: 'failed' } : { status: 'ready', range: result.data })
    })
    return () => {
      active = false
    }
  }, [needsFood, householdId, today, now])

  const range = given ?? (loaded.status === 'ready' ? loaded.range : null)
  const days = useMemo<ProposalDay[] | null>(
    () => (range ? buildFoodReport({ ...range, activity, userId, today, period: 'month', now }).days : null),
    [range, activity, userId, today, now],
  )
  const state = useMemo(
    () => early ?? buildKcalProposal({ profile, measurements, periods, status, days, recomposition, today }),
    [early, profile, measurements, periods, status, days, recomposition, today],
  )

  async function accept(proposal: KcalProposal): Promise<boolean> {
    setSaving(true)
    setError(null)
    const result = await saveKcalCorrection(householdId, userId, proposal.correctionKcal, today)
    setSaving(false)
    if (result.error) setError(result.error.message)
    else onProfileChange?.(result.data)
    return !result.error
  }

  async function decline(): Promise<boolean> {
    setSaving(true)
    setError(null)
    const result = await saveProposalDeclined(householdId, userId, today)
    setSaving(false)
    if (result.error) setError(result.error.message)
    else onProfileChange?.({ kcalCorrection: profile?.kcalCorrection ?? 0, kcalCorrectionOn: profile?.kcalCorrectionOn ?? null, kcalProposalOn: result.data })
    return !result.error
  }

  // `pending`: aún faltan las comidas para saber qué decir.
  return { state, pending: early === null && days === null, saving, error, accept, decline }
}

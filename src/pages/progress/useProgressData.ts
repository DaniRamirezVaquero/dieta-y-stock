import { useCallback, useEffect, useState } from 'react'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity, type DailyActivity } from '@/lib/activity'
import { addDays, todayISO } from '@/lib/dates'
import { fetchMembers, type Member } from '@/lib/household'
import { fetchMeasurements, fetchProfiles, type Measurement, type Profile } from '@/lib/profiles'
import { fetchTargetPeriods, type TargetPeriod } from '@/lib/targetPeriods'

export type ProgressData = {
  members: Member[]
  profile: Profile | null
  // De más nuevas a más antiguas, como las devuelve `fetchMeasurements`.
  measurements: Measurement[]
  activity: DailyActivity[] | null
  periods: TargetPeriod[]
}

export type ProgressState = { status: 'loading' } | { status: 'failed' } | ({ status: 'ready' } & ProgressData)

const byDateDesc = (a: Measurement, b: Measurement): number => b.measuredOn.localeCompare(a.measuredOn)

// Los datos de «Progreso» de una persona. Si la actividad o las etapas no cargan, el objetivo usa el perfil.
export function useProgressData(householdId: string | undefined, userId: string) {
  const [state, setState] = useState<ProgressState>({ status: 'loading' })

  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((current) => current + 1)
  }, [])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    Promise.all([
      fetchMembers(householdId),
      fetchProfiles(householdId),
      fetchMeasurements(householdId, userId),
      fetchDailyActivity(householdId, addDays(todayISO(), -ACTIVITY_LOAD_DAYS)),
      fetchTargetPeriods(householdId),
    ]).then(([members, profiles, measurements, activity, periods]) => {
      if (ignore) return
      if (!members.data || !profiles.data || !measurements.data) {
        setState({ status: 'failed' })
        return
      }
      setState({
        status: 'ready',
        members: members.data,
        profile: profiles.data.find((item) => item.userId === userId) ?? null,
        measurements: measurements.data,
        activity: activity.data,
        periods: (periods.data ?? []).filter((period) => period.userId === userId),
      })
    })
    return () => {
      ignore = true
    }
  }, [householdId, userId, attempt])

  // Recibe una función para no depender de la lista capturada al render (guardados casi simultáneos).
  const changeMeasurements = useCallback((update: (current: Measurement[]) => Measurement[]) => {
    setState((current) => (current.status === 'ready' ? { ...current, measurements: update(current.measurements).sort(byDateDesc) } : current))
  }, [])

  return { state, changeMeasurements, retry }
}

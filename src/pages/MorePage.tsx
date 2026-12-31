import { PersonSummarySkeleton } from '@/components/screenSkeletons'
import { useEffect, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity, type DailyActivity } from '@/lib/activity'
import { addDays, todayISO } from '@/lib/dates'
import { canSeeProgress, fetchMembers, type Member } from '@/lib/household'
import { fetchMeasurements, fetchProfiles, type Measurement, type Profile } from '@/lib/profiles'
import { fetchTargetPeriods, type TargetPeriod } from '@/lib/targetPeriods'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { useDataVersion } from '@/lib/useDataVersion'
import { HouseSettings } from './more/HouseSettings'
import { KitchenList } from './more/KitchenList'
import { MoreHeader } from './more/MoreHeader'
import { PersonSummary, PrivateSummary } from './more/PersonSummary'
import { PlanLoadError } from '@/pages/plan/PlanLoadError'

// El alto de la última tarjeta de resumen, para que el esqueleto reserve justo ese (issue 354).
const HEIGHT_KEY = 'more:summary-height'

const lastHeight = () => Number(localStorage.getItem(HEIGHT_KEY)) || undefined

function keepHeight(node: HTMLDivElement | null) {
  if (node?.offsetHeight) localStorage.setItem(HEIGHT_KEY, String(node.offsetHeight))
}

type Summary = {
  members: Member[]
  profiles: Profile[]
  measurements: Measurement[]
  activity: DailyActivity[] | null
  periods: TargetPeriod[]
}

export function MorePage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  // Lo de la última visita, para pintarlo ya; se actualiza por detrás.
  const [summary, setSummary] = useState<Summary | null>(() => recall(`more|${householdId}`))
  const [members, setMembers] = useState<Member[]>(summary?.members ?? [])
  const [membersFailed, setMembersFailed] = useState(false)
  const [failed, setFailed] = useState(false)
  const version = useDataVersion()
  const [attempt, setAttempt] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const today = todayISO()

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const { isCurrent } = watchWrites()
    void Promise.all([
      fetchMembers(householdId),
      fetchProfiles(householdId),
      fetchMeasurements(householdId),
      fetchDailyActivity(householdId, addDays(today, -ACTIVITY_LOAD_DAYS)),
      fetchTargetPeriods(householdId),
    ]).then(([loadedMembers, loadedProfiles, loadedMeasurements, loadedActivity, loadedPeriods]) => {
      if (ignore) return
      setMembersFailed(loadedMembers.data === null)
      setMembers(loadedMembers.data ?? [])
      if (!loadedMembers.data || !loadedProfiles.data || !loadedMeasurements.data) {
        setFailed(true)
        return
      }
      setFailed(false)
      const next: Summary = {
        members: loadedMembers.data,
        profiles: loadedProfiles.data,
        measurements: loadedMeasurements.data,
        activity: loadedActivity.data,
        periods: loadedPeriods.data ?? [],
      }
      remember(`more|${householdId}`, next, isCurrent)
      setSummary(next)
    })
    return () => { ignore = true }
  }, [householdId, today, version, attempt])

  if (auth.status !== 'signedIn' || !auth.membership) return null
  const selectedMember = members.find((member) => member.userId === selectedId)
    ?? members.find((member) => member.userId === auth.session.user.id)
    ?? members[0]
  const selectedProfile = summary?.profiles.find((profile) => profile.userId === selectedMember?.userId) ?? null
  const selectedMeasurements = (summary?.measurements ?? []).filter((measurement) => measurement.userId === selectedMember?.userId)
  const canEdit = auth.membership.role === 'admin' || selectedMember?.userId === auth.session.user.id

  return (
    <>
      <MoreHeader members={members} selectedId={selectedMember?.userId ?? ''} onSelect={setSelectedId} />
      {failed ? <PlanLoadError message="No hemos podido cargar el resumen." onRetry={() => { setFailed(false); setAttempt((current) => current + 1) }} /> : <>
        {!summary && <PersonSummarySkeleton height={lastHeight()} />}
        {selectedMember && summary && (
          <div ref={keepHeight}>
            {canSeeProgress(selectedMember, auth.session.user.id) ? <PersonSummary member={selectedMember} profile={selectedProfile} measurements={selectedMeasurements} activity={summary.activity} periods={summary.periods} today={today} canEdit={canEdit} own={selectedMember.userId === auth.session.user.id} /> : <PrivateSummary member={selectedMember} />}
          </div>
        )}
      </>}
      <h2 className="pt-[18px] pb-2 text-section">Cocina</h2>
      <KitchenList householdId={auth.membership.householdId} />
      <HouseSettings membership={auth.membership} userId={auth.session.user.id} members={members} membersFailed={membersFailed} email={auth.session.user.email} signOut={auth.signOut} />
    </>
  )
}

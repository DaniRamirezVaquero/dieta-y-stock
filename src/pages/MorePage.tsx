import { PersonSummarySkeleton } from '@/components/screenSkeletons'
import { useEffect, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity, type DailyActivity } from '@/lib/activity'
import { addDays, todayISO } from '@/lib/dates'
import { fetchMembers, type Member } from '@/lib/household'
import { fetchMeasurements, fetchProfiles, type Measurement, type Profile } from '@/lib/profiles'
import { fetchTargetPeriods, type TargetPeriod } from '@/lib/targetPeriods'
import { HouseSettings } from './more/HouseSettings'
import { KitchenList } from './more/KitchenList'
import { MoreHeader } from './more/MoreHeader'
import { PersonSummary } from './more/PersonSummary'

export function MorePage() {
  const auth = useAuth()
  const [members, setMembers] = useState<Member[]>([])
  const [membersFailed, setMembersFailed] = useState(false)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [activity, setActivity] = useState<DailyActivity[] | null>([])
  const [periods, setPeriods] = useState<TargetPeriod[]>([])
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const today = todayISO()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined

  useEffect(() => {
    if (!householdId) return
    let ignore = false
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
      setProfiles(loadedProfiles.data)
      setMeasurements(loadedMeasurements.data)
      setActivity(loadedActivity.data)
      setPeriods(loadedPeriods.data ?? [])
      setLoaded(true)
    })
    return () => { ignore = true }
  }, [householdId, today])

  if (auth.status !== 'signedIn' || !auth.membership) return null
  const selectedMember = members.find((member) => member.userId === selectedId)
    ?? members.find((member) => member.userId === auth.session.user.id)
    ?? members[0]
  const selectedProfile = profiles.find((profile) => profile.userId === selectedMember?.userId) ?? null
  const selectedMeasurements = measurements.filter((measurement) => measurement.userId === selectedMember?.userId)
  const canEdit = auth.membership.role === 'admin' || selectedMember?.userId === auth.session.user.id

  return (
    <>
      <MoreHeader members={members} selectedId={selectedMember?.userId ?? ''} onSelect={setSelectedId} />
      {failed ? <p role="alert" className="text-body text-destructive">No hemos podido cargar el resumen.</p> : <>
        {!loaded && <PersonSummarySkeleton />}
        {selectedMember && loaded && <PersonSummary member={selectedMember} profile={selectedProfile} measurements={selectedMeasurements} activity={activity} periods={periods} today={today} canEdit={canEdit} />}
      </>}
      <h2 className="pt-[18px] pb-2 text-section">Cocina</h2>
      <KitchenList householdId={auth.membership.householdId} />
      <HouseSettings membership={auth.membership} userId={auth.session.user.id} members={members} membersFailed={membersFailed} email={auth.session.user.email} signOut={auth.signOut} />
    </>
  )
}

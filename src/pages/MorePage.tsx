import { Carrot, ClipboardList, CookingPot, ListPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { LinkRow } from '@/components/LinkRow'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Card } from '@/components/ui/card'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity, type DailyActivity } from '@/lib/activity'
import { addDays, todayISO } from '@/lib/dates'
import { fetchMembers, type Member } from '@/lib/household'
import { fetchMeasurements, fetchProfiles, type Measurement, type Profile } from '@/lib/profiles'
import { fetchTargetPeriods, type TargetPeriod } from '@/lib/targetPeriods'
import { ROUTES } from '@/routes/paths'
import { HouseSettings } from './more/HouseSettings'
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
    Promise.all([
      fetchMembers(householdId), fetchProfiles(householdId), fetchMeasurements(householdId),
      fetchDailyActivity(householdId, addDays(today, -ACTIVITY_LOAD_DAYS)), fetchTargetPeriods(householdId),
    ]).then(([loadedMembers, loadedProfiles, loadedMeasurements, loadedActivity, loadedPeriods]) => {
      if (ignore) return
      setMembersFailed(loadedMembers.data === null)
      setMembers(loadedMembers.data ?? [])
      if (!loadedMembers.data || !loadedProfiles.data || !loadedMeasurements.data) { setFailed(true); return }
      setFailed(false)
      setProfiles(loadedProfiles.data); setMeasurements(loadedMeasurements.data); setActivity(loadedActivity.data)
      setPeriods(loadedPeriods.data ?? []); setLoaded(true)
    })
    return () => { ignore = true }
  }, [householdId, today])

  if (auth.status !== 'signedIn' || !auth.membership) return null
  const selectedMember = members.find((member) => member.userId === selectedId) ?? members.find((member) => member.userId === auth.session.user.id) ?? members[0]
  const selectedProfile = profiles.find((profile) => profile.userId === selectedMember?.userId) ?? null
  const selectedMeasurements = measurements.filter((measurement) => measurement.userId === selectedMember?.userId)
  const canEdit = auth.membership.role === 'admin' || selectedMember?.userId === auth.session.user.id

  return <>
    <PageHeader title="Más" />
    {failed ? <p role="alert" className="text-body text-destructive">No hemos podido cargar el resumen.</p> : <>
      {!loaded && <div aria-hidden className="min-h-40 rounded-card bg-secondary" />}
      {selectedMember && loaded && <>
        {members.length > 1 && <div className="mb-2"><Segmented label="Ver resumen de" options={members.map((member) => ({ value: member.userId, label: member.displayName }))} value={selectedMember.userId} onChange={setSelectedId} /></div>}
        <PersonSummary member={selectedMember} profile={selectedProfile} measurements={selectedMeasurements} activity={activity} periods={periods} today={today} canEdit={canEdit} />
      </>}
    </>}
    <h2 className="pt-[18px] pb-2 text-section">Cocina</h2>
    <Card className="gap-0 py-1"><LinkRow icon={ClipboardList} label="Dietas" to={ROUTES.diets} /><div className="border-t border-border" /><LinkRow icon={Carrot} label="Alimentos" to={ROUTES.foods} /><div className="border-t border-border" /><LinkRow icon={CookingPot} label="Platos" to={ROUTES.dishes} /><div className="border-t border-border" /><LinkRow icon={ListPlus} label="Opciones propias" to={ROUTES.ownOptions} /></Card>
    <HouseSettings membership={auth.membership} userId={auth.session.user.id} members={members} membersFailed={membersFailed} email={auth.session.user.email} signOut={auth.signOut} />
  </>
}

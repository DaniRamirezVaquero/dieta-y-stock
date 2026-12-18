import {
  Bell,
  Carrot,
  ClipboardList,
  CookingPot,
  HeartPulse,
  ListPlus,
  TrendingDown,
} from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { useAuth } from '@/auth/useAuth'
import { Field } from '@/components/Field'
import { InviteCode } from '@/components/InviteCode'
import { LinkRow } from '@/components/LinkRow'
import { PageHeader } from '@/components/PageHeader'
import { PersonDot } from '@/components/PersonDot'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import {
  fetchInviteCode,
  fetchMembers,
  renameHousehold,
  type Member,
  type Membership,
} from '@/lib/household'
import { ROUTES } from '@/routes/paths'
import { ShoppingMarginSection } from './ShoppingMarginSection'

import { TargetPanel } from '@/components/TargetSummary'
import { fetchMeasurements, fetchProfiles, type Measurement, type Profile } from '@/lib/profiles'
import { fetchTargetPeriods, type TargetPeriod } from '@/lib/targetPeriods'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity, type DailyActivity } from '@/lib/activity'
import { addDays, todayISO } from '@/lib/dates'
import { targetFor } from '@/lib/targets'
import { profilePath, progressPath } from '@/routes/paths'

const ROLE_LABEL = { admin: 'Administra', viewer: 'Miembro' } as const

function InviteSection({ code }: { code: string }) {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <CardTitle>Código para invitar</CardTitle>
      <p className="text-body text-muted-foreground">Compártelo con tu pareja para que se una.</p>
      <InviteCode code={code} />
    </div>
  )
}

function RenameSection({ membership }: { membership: Membership }) {
  const { refreshMembership } = useAuth()
  const errorId = useId()
  const [renaming, setRenaming] = useState(false)
  const [newName, setNewName] = useState(membership.householdName)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    const { error: failure } = await renameHousehold(membership.householdId, newName)
    setSaving(false)
    if (failure) {
      setError(failure.message)
      return
    }
    setError(null)
    setRenaming(false)
    await refreshMembership()
  }

  function cancel() {
    setRenaming(false)
    setError(null)
    setNewName(membership.householdName)
  }

  if (!renaming) {
    return (
      <div className="border-t border-border pt-3">
        <Button type="button" variant="outline" onClick={() => setRenaming(true)}>
          Cambiar nombre
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={handleRename} className="flex flex-col gap-3 border-t border-border pt-3">
      <Field
        label="Nombre de la casa"
        required
        maxLength={60}
        errorId={error ? errorId : undefined}
        value={newName}
        onChange={(event) => setNewName(event.target.value)}
      />
      {error && (
        <p id={errorId} role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving} className="flex-1">
          {saving ? 'Guardando…' : 'Guardar'}
        </Button>
        <Button type="button" variant="outline" onClick={cancel}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}

function CasaSection({ membership, userId }: { membership: Membership; userId: string }) {
  const isAdmin = membership.role === 'admin'
  const [members, setMembers] = useState<Member[]>([])
  const [membersFailed, setMembersFailed] = useState(false)
  const [inviteCode, setInviteCode] = useState<string | null>(null)

  useEffect(() => {
    let ignore = false
    fetchMembers(membership.householdId).then(({ data }) => {
      if (ignore) return
      setMembersFailed(data === null)
      if (data) setMembers(data)
    })
    if (isAdmin) {
      fetchInviteCode(membership.householdId).then(({ data }) => {
        if (!ignore) setInviteCode(data)
      })
    }
    return () => {
      ignore = true
    }
  }, [membership.householdId, isAdmin])

  const adminName = members.find((member) => member.role === 'admin')?.displayName

  return (
    <>
      <h2 className="pt-[18px] pb-2 text-section">{membership.householdName}</h2>
      <Card>
        {membersFailed && (
          <p role="alert" className="text-body text-destructive">
            No hemos podido cargar quién vive en la casa. Vuelve a entrar en Más en un momento.
          </p>
        )}
        <ul className="flex flex-col">
          {members.map((member) => (
            <li key={member.userId} className="flex min-h-12 items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <PersonDot name={member.displayName} person={member.color === 'p2' ? 2 : 1} />
                {member.userId === userId && <span className="text-label text-muted-foreground">(tú)</span>}
              </span>
              <Badge>{ROLE_LABEL[member.role]}</Badge>
            </li>
          ))}
        </ul>
        {isAdmin && inviteCode && <InviteSection code={inviteCode} />}
        <ShoppingMarginSection householdId={membership.householdId} />
        {isAdmin && <RenameSection membership={membership} />}
        {!isAdmin && adminName && (
          <p className="border-t border-border pt-3 text-body text-muted-foreground">
            Solo {adminName} cambia los ajustes de la casa.
          </p>
        )}
      </Card>
    </>
  )
}

function TargetsSection({ householdId }: { householdId: string }) {
  const [members, setMembers] = useState<Member[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [activity, setActivity] = useState<DailyActivity[] | null>([])
  const [periods, setPeriods] = useState<TargetPeriod[]>([])
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let ignore = false
    Promise.all([
      fetchMembers(householdId),
      fetchProfiles(householdId),
      fetchMeasurements(householdId),
      fetchDailyActivity(householdId, addDays(todayISO(), -ACTIVITY_LOAD_DAYS)),
      fetchTargetPeriods(householdId),
    ]).then(
      ([loadedMembers, loadedProfiles, loadedMeasurements, loadedActivity, loadedPeriods]) => {
        if (ignore) return
        if (!loadedMembers.data || !loadedProfiles.data || !loadedMeasurements.data) {
          setFailed(true)
          return
        }
        setFailed(false)
        setMembers(loadedMembers.data)
        setProfiles(loadedProfiles.data)
        setMeasurements(loadedMeasurements.data)
        // Si la actividad no carga, el objetivo usa el nivel de actividad del perfil.
        setActivity(loadedActivity.data)
        setPeriods(loadedPeriods.data ?? [])
        setLoaded(true)
      },
    )
    return () => {
      ignore = true
    }
  }, [householdId])

  const now = new Date()

  return (
    <>
      <h2 className="pt-[18px] pb-2 text-section">Objetivo diario</h2>
      {failed ? (
        <p role="alert" className="text-body text-destructive">
          No hemos podido cargar los objetivos.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {!loaded &&
            [1, 2].map((slot) => <div key={slot} aria-hidden className="min-h-[93px] rounded-inner bg-secondary" />)}
          {members.map((member) => (
            <TargetPanel
              key={member.userId}
              name={member.displayName}
              person={member.color === 'p2' ? 2 : 1}
              href={profilePath(member.userId)}
              status={targetFor(
                profiles.find((profile) => profile.userId === member.userId) ?? null,
                measurements.filter((measurement) => measurement.userId === member.userId),
                now,
                activity,
                periods,
              )}
            />
          ))}
        </div>
      )}
    </>
  )
}

export function MorePage() {
  const auth = useAuth()

  if (auth.status !== 'signedIn' || !auth.membership) return null

  return (
    <>
      <PageHeader title="Más" />
      <TargetsSection householdId={auth.membership.householdId} />
      <CasaSection membership={auth.membership} userId={auth.session.user.id} />
      <h2 className="pt-[18px] pb-2 text-section">Seguimiento</h2>
      <Card className="gap-0 py-1">
        <LinkRow icon={TrendingDown} label="Progreso" to={progressPath(auth.session.user.id)} />
      </Card>
      <h2 className="pt-[18px] pb-2 text-section">Cocina</h2>
      <Card className="gap-0 py-1">
        <LinkRow icon={ClipboardList} label="Dietas" to={ROUTES.diets} />
        <div className="border-t border-border" />
        <LinkRow icon={Carrot} label="Alimentos" to={ROUTES.foods} />
        <div className="border-t border-border" />
        <LinkRow icon={CookingPot} label="Platos" to={ROUTES.dishes} />
        <div className="border-t border-border" />
        <LinkRow icon={ListPlus} label="Opciones propias" to={ROUTES.ownOptions} />
      </Card>
      <h2 className="pt-[18px] pb-2 text-section">Sesión</h2>
      <Card>
        <div className="-my-1">
          <LinkRow icon={Bell} label="Avisos" to={ROUTES.notifications} />
          <div className="border-t border-border" />
          <LinkRow icon={HeartPulse} label="Salud" to={ROUTES.health} />
        </div>
        <p className="text-body text-muted-foreground">Has entrado como {auth.session.user.email}.</p>
        <Button type="button" variant="outline" onClick={() => void auth.signOut()}>
          Cerrar sesión
        </Button>
      </Card>
    </>
  )
}

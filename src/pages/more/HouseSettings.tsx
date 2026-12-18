import { Bell, ChevronDown, HeartPulse } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent, type SyntheticEvent } from 'react'
import { useAuth } from '@/auth/useAuth'
import { Field } from '@/components/Field'
import { InviteCode } from '@/components/InviteCode'
import { LinkRow } from '@/components/LinkRow'
import { PersonDot } from '@/components/PersonDot'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { fetchInviteCode, renameHousehold, type Member, type Membership } from '@/lib/household'
import { ROUTES } from '@/routes/paths'
import { ShoppingMarginSection } from '../ShoppingMarginSection'

const ROLE_LABEL = { admin: 'Administra', viewer: 'Miembro' } as const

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
    if (failure) { setError(failure.message); return }
    setError(null)
    setRenaming(false)
    await refreshMembership()
  }

  function cancel() {
    setRenaming(false); setError(null); setNewName(membership.householdName)
  }

  if (!renaming) return <div className="border-t border-border pt-3"><Button type="button" variant="outline" onClick={() => setRenaming(true)}>Cambiar nombre</Button></div>
  return (
    <form onSubmit={handleRename} className="flex flex-col gap-3 border-t border-border pt-3">
      <Field label="Nombre de la casa" required maxLength={60} errorId={error ? errorId : undefined} value={newName} onChange={(event) => setNewName(event.target.value)} />
      {error && <p id={errorId} role="alert" className="text-body text-destructive">{error}</p>}
      <div className="flex gap-2"><Button type="submit" disabled={saving} className="flex-1">{saving ? 'Guardando…' : 'Guardar'}</Button><Button type="button" variant="outline" onClick={cancel}>Cancelar</Button></div>
    </form>
  )
}

export function HouseSettings({ membership, userId, members, membersFailed, email, signOut }: {
  membership: Membership; userId: string; members: Member[]; membersFailed: boolean; email: string | undefined; signOut: () => Promise<void>
}) {
  const isAdmin = membership.role === 'admin'
  const [inviteCode, setInviteCode] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!isAdmin || !open) return
    let ignore = false
    fetchInviteCode(membership.householdId).then(({ data }) => { if (!ignore) setInviteCode(data) })
    return () => { ignore = true }
  }, [membership.householdId, isAdmin, open])
  const adminName = members.find((member) => member.role === 'admin')?.displayName

  return (
    <details className="group mt-4" onToggle={(event: SyntheticEvent<HTMLDetailsElement>) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-control px-1 text-section focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        Ajustes<ChevronDown aria-hidden className="size-5 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      {open && <div className="flex flex-col gap-3 pt-2">
        <h2 className="text-section">{membership.householdName}</h2>
        <Card>
          {membersFailed && <p role="alert" className="text-body text-destructive">No hemos podido cargar quién vive en la casa. Vuelve a entrar en Más en un momento.</p>}
          <ul className="flex flex-col">{members.map((member) => <li key={member.userId} className="flex min-h-12 items-center justify-between gap-2"><span className="inline-flex min-w-0 items-center gap-1.5 truncate"><PersonDot name={member.displayName} person={member.color === 'p2' ? 2 : 1} />{member.userId === userId && <span className="text-label text-muted-foreground">(tú)</span>}</span><Badge>{ROLE_LABEL[member.role]}</Badge></li>)}</ul>
          {isAdmin && inviteCode && <div className="flex flex-col gap-2 border-t border-border pt-3"><CardTitle>Código para invitar</CardTitle><p className="text-body text-muted-foreground">Compártelo con tu pareja para que se una.</p><InviteCode code={inviteCode} /></div>}
          <ShoppingMarginSection householdId={membership.householdId} />
          {isAdmin && <RenameSection membership={membership} />}
          {!isAdmin && adminName && <p className="border-t border-border pt-3 text-body text-muted-foreground">Solo {adminName} cambia los ajustes de la casa.</p>}
        </Card>
        <Card className="gap-0 py-1">
          <LinkRow icon={Bell} label="Avisos" to={ROUTES.notifications} />
          <div className="border-t border-border" />
          <LinkRow icon={HeartPulse} label="Salud" to={ROUTES.health} />
          <p className="px-3 py-2 text-body text-muted-foreground">Has entrado como {email}.</p>
          <div className="px-3 pb-2"><Button type="button" variant="outline" onClick={() => void signOut()}>Cerrar sesión</Button></div>
        </Card>
      </div>}
    </details>
  )
}

import { InviteCodeSkeleton } from '@/components/screenSkeletons'
import { Bell, ChevronRight, HeartPulse, House, Pencil, SlidersHorizontal, UserRound } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent, type SyntheticEvent } from 'react'
import { useAuth } from '@/auth/useAuth'
import { Field } from '@/components/Field'
import { InviteCode } from '@/components/InviteCode'
import { PersonDot } from '@/components/PersonDot'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CardTitle } from '@/components/ui/card'
import { fetchInviteCode, renameHousehold, type Member, type Membership } from '@/lib/household'
import { MARGIN_HASH, ROUTES } from '@/routes/paths'
import { Link, useLocation } from 'react-router'
import { ShoppingMarginSection } from '../ShoppingMarginSection'

const ROLE_LABEL = { admin: 'Admin', viewer: 'Miembro' } as const

export function HouseSettings({ membership, userId, members, membersFailed, email, signOut }: {
  membership: Membership
  userId: string
  members: Member[]
  membersFailed: boolean
  email: string | undefined
  signOut: () => Promise<void>
}) {
  const { refreshMembership } = useAuth()
  const isAdmin = membership.role === 'admin'
  const [inviteCode, setInviteCode] = useState<string | null>(null)
  // Se llega desde «Margen de compra» en la lista: abierto y con el margen a la vista.
  const wantsMargin = useLocation().hash === MARGIN_HASH
  const [open, setOpen] = useState(wantsMargin)
  const [renaming, setRenaming] = useState(false)
  const [newName, setNewName] = useState(membership.householdName)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const errorId = useId()

  useEffect(() => {
    if (!isAdmin || !open) return
    let ignore = false
    void fetchInviteCode(membership.householdId).then(({ data }) => { if (!ignore) setInviteCode(data) })
    return () => { ignore = true }
  }, [membership.householdId, isAdmin, open])

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    const result = await renameHousehold(membership.householdId, newName)
    setSaving(false)
    if (result.error) { setError(result.error.message); return }
    setError(null)
    setRenaming(false)
    await refreshMembership()
  }

  function cancelRename() {
    setRenaming(false)
    setError(null)
    setNewName(membership.householdName)
  }

  return (
    <details open={open} className="group mt-4 rounded-card bg-card p-3.5 text-card-foreground shadow-recipiente dark:ring-1 dark:ring-border" onToggle={(event: SyntheticEvent<HTMLDetailsElement>) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-inner focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1"><span className="block text-section">Ajustes</span><span className="block text-label text-muted-foreground">Casa, avisos, salud y sesión</span></span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
      </summary>
      {open && <div className="flex flex-col gap-3 pt-3">
        <section aria-labelledby="settings-house" className="flex flex-col gap-1">
          <CardTitle id="settings-house" className="flex items-center gap-2 pb-1"><House aria-hidden className="size-4" />Casa</CardTitle>
          {membersFailed && <p role="alert" className="text-body text-destructive">No hemos podido cargar quién vive en la casa. Vuelve a entrar en Más en un momento.</p>}
          <div className="flex min-h-12 items-center gap-2 rounded-inner px-1">
            <div className="min-w-0 flex-1"><p className="truncate font-[650]" title={membership.householdName}>{membership.householdName}</p><p className="text-label text-muted-foreground">Nombre de la casa</p></div>
            {isAdmin && <Button type="button" variant="outline" size="icon" aria-label="Cambiar nombre de la casa" onClick={() => setRenaming((value) => !value)}><Pencil aria-hidden className="size-4" /></Button>}
          </div>
          {renaming && <form onSubmit={handleRename} className="flex flex-col gap-3 rounded-inner bg-secondary p-3">
            <Field label="Nombre de la casa" required maxLength={60} errorId={error ? errorId : undefined} value={newName} onChange={(event) => setNewName(event.target.value)} />
            {error && <p id={errorId} role="alert" className="text-body text-destructive">{error}</p>}
            <div className="flex gap-2"><Button type="submit" disabled={saving} className="flex-1">{saving ? 'Guardando…' : 'Guardar'}</Button><Button type="button" variant="outline" onClick={cancelRename}>Cancelar</Button></div>
          </form>}
          <ul className="flex flex-col">{members.map((member) => <li key={member.userId} className="flex min-h-12 items-center gap-2 rounded-inner px-1">
            <PersonDot name={member.displayName} person={member.color === 'p2' ? 2 : 1} />
            {member.userId === userId && <span className="sr-only">(tú)</span>}
            <span className="flex-1" />
            <Badge>{ROLE_LABEL[member.role]}</Badge>
          </li>)}</ul>
          {isAdmin && <div className="rounded-inner bg-secondary p-3 text-center">
            <p className="text-label text-muted-foreground">Código de invitación</p>
            {inviteCode ? <InviteCode code={inviteCode} copyTextLabel centered /> : <InviteCodeSkeleton />}
          </div>}
          <div className="border-t border-border pt-2"><ShoppingMarginSection householdId={membership.householdId} initialOpen={wantsMargin} /></div>
          {!isAdmin && <p className="border-t border-border pt-2 text-body text-muted-foreground">Solo {members.find((member) => member.role === 'admin')?.displayName ?? 'quien administra la casa'} cambia el nombre y la invitación.</p>}
        </section>
        <section aria-labelledby="settings-account" className="flex flex-col gap-1 border-t border-border pt-3">
          <CardTitle id="settings-account" className="flex items-center gap-2 pb-1"><UserRound aria-hidden className="size-4" />Tu cuenta</CardTitle>
          <Link to={ROUTES.notifications} className="flex min-h-12 items-center gap-3 rounded-inner px-1 focus-visible:outline-2 focus-visible:outline-ring"><Bell aria-hidden className="size-5 text-muted-foreground" /><span className="min-w-0 flex-1"><b>Avisos</b><small className="block text-label text-muted-foreground">Comida, compra, batido, peso y revisión</small></span><ChevronRight aria-hidden className="size-5 text-muted-foreground" /></Link>
          <Link to={ROUTES.health} className="flex min-h-12 items-center gap-3 rounded-inner px-1 focus-visible:outline-2 focus-visible:outline-ring"><HeartPulse aria-hidden className="size-5 text-muted-foreground" /><span className="min-w-0 flex-1"><b>Salud</b><small className="block text-label text-muted-foreground">Health Connect</small></span><ChevronRight aria-hidden className="size-5 text-muted-foreground" /></Link>
          <p className="break-all py-2 text-label text-muted-foreground">Has entrado como {email ?? '—'}</p>
          <Button type="button" variant="destructive" className="w-full" onClick={() => void signOut()}>Cerrar sesión</Button>
        </section>
      </div>}
    </details>
  )
}

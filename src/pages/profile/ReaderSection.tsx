import { ReaderSectionSkeleton } from '@/components/screenSkeletons'
import { Check, Clock, ClockAlert, Copy, Link as LinkIcon, Share2, Stethoscope, UserRoundX, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { FloatingNotice } from '@/components/FloatingNotice'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { copyText } from '@/lib/clipboard'
import { daysBetween, formatDayRecent, todayISO } from '@/lib/dates'
import type { Measurement } from '@/lib/profiles'
import { cancelReaderInvite, createReaderInvite, fetchMyReader, restoreReader, revokeReader, type MyReader } from '@/lib/reader'
import type { Result } from '@/lib/result'
import { readerInvitePath } from '@/routes/paths'

type LoadState = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; reader: MyReader }

const SEEN = ['Tu perfil y tu objetivo', 'Tu peso, tus medidas y tus fotos', 'Lo que has comido frente al plan', 'Tus dietas', 'Cómo dices que te has encontrado (hambre, energía, digestión y tus notas)']

type ReaderSectionProps = {
  userId: string
  // La otra persona de la casa, si la hay: sus datos no se comparten.
  otherName: string | null
  measurements: Measurement[]
}

type Pending = Extract<MyReader, { kind: 'pending' }>
type Active = Extract<MyReader, { kind: 'active' }>
type Actions = { busy: boolean; run: (action: () => Promise<Result<null>>) => void }

function NoReader({ otherName, busy, run }: Actions & { otherName: string | null }) {
  return (
    <Card>
      <p>Dale acceso para que vea cómo vas antes de la revisión. Entra con su propia cuenta y solo puede mirar.</p>
      <div className="flex flex-col gap-2 rounded-inner bg-secondary p-3">
        <span className="text-label">Verá</span>
        <ul className="flex flex-col gap-2">
          {SEEN.map((item) => (
            <li key={item} className="flex gap-2.5">
              <Check className="mt-0.5 size-[18px] shrink-0 text-primary" strokeWidth={2.2} aria-hidden />
              {item}
            </li>
          ))}
        </ul>
        <span className="pt-1.5 text-label">No verá</span>
        <p className="flex gap-2.5">
          <X className="mt-0.5 size-[18px] shrink-0 text-muted-foreground" strokeWidth={2.2} aria-hidden />
          <span className="min-w-0 break-words">{otherName ? `Nada de ${otherName}, ni el stock ni la compra` : 'Ni el stock ni la compra'}</span>
        </p>
      </div>
      <Button type="button" disabled={busy} onClick={() => run(createReaderInvite)}>
        <LinkIcon strokeWidth={1.9} aria-hidden />
        Crear enlace de invitación
      </Button>
    </Card>
  )
}

function expiryText(expiresAt: string, today: string): string {
  const day = todayISO(new Date(expiresAt))
  const left = daysBetween(today, day)
  const when = left <= 0 ? 'hoy' : left === 1 ? 'mañana' : `dentro de ${left} días`
  return `Caduca el ${formatDayRecent(day, today)}, ${when}`
}

function PendingInvite({ reader, busy, run }: Actions & { reader: Pending }) {
  const today = todayISO()
  const [notice, setNotice] = useState('')
  const [manual, setManual] = useState(false)
  // En el APK también vale: abre la web desplegada (`server.url` de Capacitor), así que el origen es el público.
  const url = `${window.location.origin}${readerInvitePath(reader.token)}`
  const canShare = typeof navigator.share === 'function'

  async function copy() {
    const outcome = await copyText(url)
    setManual(outcome === 'manual')
    setNotice(outcome === 'copied' ? 'Copiado' : 'Mantén pulsado para copiar')
  }

  async function share() {
    try {
      await navigator.share({ url })
    } catch {
      // Cancelar el panel de compartir no es un error.
    }
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-section">Enlace sin usar</h3>
          <p className="pt-0.5 text-label font-normal text-muted-foreground tabular-nums">{expiryText(reader.expiresAt, today)}</p>
        </div>
        <Badge>
          <Clock strokeWidth={1.9} aria-hidden />
          Pendiente
        </Badge>
      </div>
      <div className="flex min-h-[60px] items-center gap-2 rounded-inner bg-secondary py-2 pr-2 pl-3.5">
        <span className={manual ? 'min-w-0 flex-1 font-[650] break-all select-all' : 'min-w-0 flex-1 truncate font-[650] select-all'}>
          {url.replace(/^https?:\/\//, '')}
        </span>
        {canShare && (
          <Button type="button" variant="outline" size="icon" aria-label="Copiar enlace" onClick={() => void copy()}>
            <Copy strokeWidth={1.9} aria-hidden />
          </Button>
        )}
      </div>
      <p role="status" className="text-label font-normal text-muted-foreground empty:hidden">
        {notice}
      </p>
      {canShare ? (
        <Button type="button" onClick={() => void share()}>
          <Share2 strokeWidth={1.9} aria-hidden />
          Compartir enlace
        </Button>
      ) : (
        <Button type="button" onClick={() => void copy()}>
          <Copy strokeWidth={1.9} aria-hidden />
          Copiar enlace
        </Button>
      )}
      <p className="text-label font-normal text-muted-foreground">
        Vale para una sola cuenta. Quien lo abra verá tus datos, así que mándaselo solo a tu nutricionista.
      </p>
      <Button type="button" variant="destructive" disabled={busy} onClick={() => run(cancelReaderInvite)}>
        Anular enlace
      </Button>
    </Card>
  )
}

function ExpiredInvite({ reader, busy, run }: Actions & { reader: Pending }) {
  const today = todayISO()
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-section">El enlace ha caducado</h3>
          <p className="pt-0.5 text-label font-normal text-muted-foreground tabular-nums">
            Caducó el {formatDayRecent(todayISO(new Date(reader.expiresAt)), today)} sin usarse
          </p>
        </div>
        <Badge variant="warning">
          <ClockAlert strokeWidth={1.9} aria-hidden />
          Caducado
        </Badge>
      </div>
      <p className="text-muted-foreground">Crea otro y vuelve a mandárselo. El anterior ya no sirve.</p>
      <Button type="button" disabled={busy} onClick={() => run(createReaderInvite)}>
        <LinkIcon strokeWidth={1.9} aria-hidden />
        Crear otro enlace
      </Button>
    </Card>
  )
}

function ActiveReader({ reader, lastVisit, busy, onRevoke }: { reader: Active; lastVisit: string | null; busy: boolean; onRevoke: () => void }) {
  const today = todayISO()
  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-inner bg-secondary">
          <Stethoscope className="size-5" strokeWidth={1.9} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-section [overflow-wrap:anywhere]">{reader.name}</h3>
          <p className="pt-0.5 text-label font-normal [overflow-wrap:anywhere] text-muted-foreground">{reader.email}</p>
        </div>
      </div>
      <dl className="flex flex-col gap-2 border-t border-border pt-3">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Con acceso desde</dt>
          <dd className="font-[650] tabular-nums">{formatDayRecent(todayISO(new Date(reader.since)), today)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Última visita marcada</dt>
          <dd className="font-[650] tabular-nums">{lastVisit ? formatDayRecent(lastVisit, today) : 'Ninguna todavía'}</dd>
        </div>
      </dl>
      <p className="text-label font-normal text-muted-foreground">
        Ve tu perfil, tu peso y medidas, tus fotos, lo que comes, tus dietas y cómo dices que te has encontrado, con tus notas. No puede cambiar nada.
      </p>
      <Button type="button" variant="destructive" disabled={busy} onClick={onRevoke}>
        <UserRoundX strokeWidth={1.9} aria-hidden />
        Quitar acceso
      </Button>
    </Card>
  )
}

// «Tu nutricionista» en el perfil propio (fase 59): invitar, ver quién tiene acceso y quitarlo.
export function ReaderSection({ userId, otherName, measurements }: ReaderSectionProps) {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [removed, setRemoved] = useState<{ linkId: string; name: string } | null>(null)

  const load = useCallback(async () => {
    const { data, error: failure } = await fetchMyReader(userId)
    setState(failure ? { status: 'failed', message: failure.message } : { status: 'ready', reader: data })
  }, [userId])
  useEffect(() => {
    // La carga solo cambia el estado al llegar la respuesta.
    // oxlint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  // Hace el cambio y vuelve a leer; los botones esperan a las dos cosas.
  async function perform(action: () => Promise<Result<null>>, onDone?: () => void) {
    setBusy(true)
    setError(null)
    const { error: failure } = await action()
    if (failure) setError(failure.message)
    else {
      await load()
      onDone?.()
    }
    setBusy(false)
  }

  const run: Actions['run'] = (action) => {
    setRemoved(null)
    void perform(action)
  }

  function revoke(reader: Active) {
    void perform(
      () => revokeReader(reader.linkId),
      () => setRemoved({ linkId: reader.linkId, name: reader.name }),
    )
  }

  function undo() {
    if (!removed) return
    const { linkId } = removed
    setRemoved(null)
    void perform(() => restoreReader(linkId))
  }

  const reader = state.status === 'ready' ? state.reader : null
  const lastVisit = measurements.filter((item) => item.visit).reduce<string | null>((last, item) => (last && last > item.measuredOn ? last : item.measuredOn), null)

  return (
    <>
      <h2 className="pt-[18px] pb-2 text-section">Tu nutricionista</h2>
      {state.status === 'loading' && <ReaderSectionSkeleton />}
      {state.status === 'failed' && (
        <Card>
          <p role="alert" className="text-destructive">
            {state.message}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setState({ status: 'loading' })
              void load()
            }}
          >
            Reintentar
          </Button>
        </Card>
      )}
      {reader?.kind === 'none' && <NoReader otherName={otherName} busy={busy} run={run} />}
      {reader?.kind === 'pending' &&
        (reader.expired ? <ExpiredInvite reader={reader} busy={busy} run={run} /> : <PendingInvite key={reader.token} reader={reader} busy={busy} run={run} />)}
      {reader?.kind === 'active' && <ActiveReader reader={reader} lastVisit={lastVisit} busy={busy} onRevoke={() => revoke(reader)} />}
      {error && (
        <p role="alert" className="pt-2 text-body text-destructive">
          {error}
        </p>
      )}
      <FloatingNotice
        className="mt-3"
        message={removed ? `${removed.name} ya no ve tus datos.` : null}
        onDismiss={() => setRemoved(null)}
        onUndo={removed ? undo : undefined}
      />
    </>
  )
}

import { ClockAlert, Link2 } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { FullScreenSpinner } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { BrandMark } from '@/components/BrandMark'
import { Field, PasswordField } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { authErrorMessage } from '@/lib/authErrors'
import { acceptReaderInvite, fetchReaderInvite, READER_NAME_MAX, type ReaderInvite } from '@/lib/reader'
import { supabase } from '@/lib/supabase'
import { ROUTES } from '@/routes/paths'
import { DeadEnd } from './DeadEnd'

const MIN_PASSWORD_LENGTH = 6

type InviteState = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; invite: ReaderInvite }

// La marca y el saludo a la izquierda (arriba en el móvil); el formulario a la derecha (debajo).
function InviteLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-4 pt-16 pb-6 lg:grid lg:max-w-[972px] lg:grid-cols-[minmax(0,1fr)_440px] lg:content-center lg:items-center lg:gap-20 lg:pt-6">
      <div className="min-w-0 break-words">
        <BrandMark />
        <PageHeader title={title} subtitle={subtitle} />
      </div>
      <div className="min-w-0">{children}</div>
    </main>
  )
}

export function ReaderInvitePage() {
  const { token = '' } = useParams()
  const auth = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const errorId = useId()
  const [state, setState] = useState<InviteState>({ status: 'loading' })
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmEmail, setConfirmEmail] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const refreshing = useRef(false)

  const load = useCallback(async () => {
    const { data, error: failure } = await fetchReaderInvite(token)
    setState(failure ? { status: 'failed', message: failure.message } : { status: 'ready', invite: data })
  }, [token])
  useEffect(() => {
    // La carga solo cambia el estado al llegar la respuesta.
    // oxlint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  // Aceptada la invitación, se vuelve a preguntar quién es (ya con la sesión cargada) y se entra en la vista.
  useEffect(() => {
    if (!accepted || auth.status !== 'signedIn' || refreshing.current) return
    refreshing.current = true
    void auth.refreshMembership().then(() => navigate(ROUTES.reader, { replace: true }))
  }, [accepted, auth, navigate])

  async function accept() {
    const { error: failure } = await acceptReaderInvite(token, name)
    if (failure) setError(failure.message)
    else setAccepted(true)
  }

  async function signUpAndAccept() {
    const { data, error: failure } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: window.location.href },
    })
    if (failure) setError(authErrorMessage(failure))
    else if (!data.session) setConfirmEmail(true)
    else await accept()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    // Antes de crear la cuenta: sin nombre válido no se puede aceptar.
    if (!name.trim()) return setError('Escribe tu nombre.')
    const needsAccount = auth.status === 'signedOut'
    if (needsAccount && password.length < MIN_PASSWORD_LENGTH) return setError(`La contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`)
    setBusy(true)
    if (needsAccount) await signUpAndAccept()
    else await accept()
    setBusy(false)
  }

  const invite = state.status === 'ready' ? state.invite : null
  if (auth.status === 'signedIn' && auth.reader?.active && invite?.status === 'used' && !accepted) return <Navigate to={ROUTES.reader} replace />
  if (auth.status === 'membershipError') {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col items-start justify-center gap-3 px-4">
        <p role="alert" className="text-body">
          No hemos podido cargar tus datos. Revisa la conexión e inténtalo de nuevo.
        </p>
        <Button type="button" onClick={() => void auth.refreshMembership()}>
          Reintentar
        </Button>
      </main>
    )
  }
  // Mientras se envía no se tapa el formulario, aunque la sesión esté cargando.
  if (accepted || state.status === 'loading' || (auth.status === 'loading' && !busy)) return <FullScreenSpinner />
  if (state.status === 'failed') {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col items-start justify-center gap-3 px-4">
        <p role="alert" className="text-body">
          {state.message}
        </p>
        <Button
          type="button"
          onClick={() => {
            setState({ status: 'loading' })
            void load()
          }}
        >
          Reintentar
        </Button>
      </main>
    )
  }
  if (state.invite.status === 'invalid') {
    return (
      <DeadEnd icon={ClockAlert} title="Este enlace ya no vale">
        Ha caducado o lo han anulado. Pide a quien te lo mandó que cree otro desde su perfil.
      </DeadEnd>
    )
  }
  if (state.invite.status === 'used') {
    return (
      <DeadEnd
        icon={Link2}
        title="Este enlace ya se ha usado"
        action={
          <Button asChild>
            <Link to={ROUTES.signIn} state={{ from: location }}>
              Entrar
            </Link>
          </Button>
        }
      >
        Solo sirve para crear una cuenta. Si fuiste tú, entra con tu email y tu contraseña.
      </DeadEnd>
    )
  }

  const { person } = state.invite
  const signedIn = auth.status === 'signedIn'
  const title = `Mira cómo va ${person}`

  if (auth.status === 'signedIn' && auth.membership) {
    return (
      <InviteLayout title="Este enlace es para tu nutricionista" subtitle={`Sirve para que vea los datos de ${person}. Mándaselo a quien vaya a mirarlos.`}>
        <Button asChild variant="outline" className="w-full">
          <Link to={ROUTES.today}>Ir a Hoy</Link>
        </Button>
      </InviteLayout>
    )
  }

  const invalidId = error ? errorId : undefined
  return (
    <InviteLayout
      title={title}
      subtitle={`${signedIn ? 'Di cómo te llamas para ver' : 'Crea tu cuenta para ver'} su evolución y cómo sigue la dieta. Solo podrás mirar: no puedes cambiar nada.`}
    >
      {confirmEmail && !signedIn ? (
        <Card role="status">
          <p>Te hemos enviado un email para confirmar la cuenta. Cuando lo confirmes, vuelve a abrir este enlace y terminarás el alta.</p>
        </Card>
      ) : (
        <Card className="lg:gap-4 lg:p-5">
          <form onSubmit={submit} className="flex flex-col gap-3 lg:gap-4">
            <Field
              label="Tu nombre"
              autoComplete="name"
              required
              maxLength={READER_NAME_MAX}
              hint={`${person} lo verá en su perfil.`}
              errorId={invalidId}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {!signedIn && (
              <>
                <Field
                  label="Email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  errorId={invalidId}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
                <PasswordField
                  label="Contraseña"
                  autoComplete="new-password"
                  hint={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres.`}
                  required
                  errorId={invalidId}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </>
            )}
            {error && (
              <p id={errorId} role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? 'Un momento…' : signedIn ? 'Ver su evolución' : 'Crear cuenta y ver su evolución'}
            </Button>
          </form>
        </Card>
      )}
      {!signedIn && (
        <p className="pt-4 text-center text-body text-muted-foreground">
          ¿Ya tienes cuenta?{' '}
          <Link to={ROUTES.signIn} state={{ from: location }} className="-mx-1 -my-3 inline-block px-1 py-3 font-[650] text-primary underline underline-offset-4">
            Entra
          </Link>
        </p>
      )}
    </InviteLayout>
  )
}

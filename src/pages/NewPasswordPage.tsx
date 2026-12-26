import { CircleCheck, ClockAlert } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { AuthNotice, AuthShell } from '@/components/AuthShell'
import { PasswordField } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { NewPasswordSkeleton } from '@/components/screenSkeletons'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { authErrorMessage } from '@/lib/authErrors'
import { forgetRecoveryLink, recoveryLink } from '@/lib/recoveryLink'
import { supabase } from '@/lib/supabase'
import { ROUTES } from '@/routes/paths'

const MIN_PASSWORD_LENGTH = 6
// Errores de `updateUser` que dicen que la sesión del enlace ya no existe.
const DEAD_SESSION = ['session_not_found', 'session_expired']

type State = { step: 'checking' } | { step: 'expired' } | { step: 'form'; email: string } | { step: 'done' }

export function NewPasswordPage() {
  const errorId = useId()
  const [expiredLink] = useState(() => recoveryLink() === 'expired')
  const [state, setState] = useState<State>(expiredLink ? { step: 'expired' } : { step: 'checking' })
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    forgetRecoveryLink()
    // Con un enlace gastado puede haber una sesión de antes: no vale para cambiar nada desde aquí.
    if (expiredLink) return
    let ignore = false
    void supabase.auth.getSession().then(({ data }) => {
      if (ignore) return
      setState(data.session ? { step: 'form', email: data.session.user.email ?? '' } : { step: 'expired' })
    })
    return () => {
      ignore = true
    }
  }, [expiredLink])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password.length < MIN_PASSWORD_LENGTH) {
      return setError(`La contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`)
    }
    setSaving(true)
    setError(null)
    const { error: failure } = await supabase.auth.updateUser({ password })
    setSaving(false)
    if (!failure) return setState({ step: 'done' })
    if (failure.name === 'AuthSessionMissingError' || DEAD_SESSION.includes(failure.code ?? '')) return setState({ step: 'expired' })
    setError(authErrorMessage(failure))
  }

  if (state.step === 'checking') return <NewPasswordSkeleton />

  if (state.step === 'expired') {
    return (
      <AuthNotice icon={ClockAlert} title="Este enlace ya no vale">
        <p className="text-muted-foreground">Ha caducado o ya se ha usado. Pide otro y te llega en un momento.</p>
        <div className="flex flex-col gap-1">
          <Button asChild className="w-full">
            <Link to={ROUTES.recoverPassword}>Pedir otro enlace</Link>
          </Button>
          <Button asChild variant="link" className="w-full hover:no-underline">
            <Link to={ROUTES.signIn}>Volver a entrar</Link>
          </Button>
        </div>
      </AuthNotice>
    )
  }

  if (state.step === 'done') {
    return (
      <AuthNotice icon={CircleCheck} title="Contraseña cambiada">
        <p className="text-muted-foreground">
          Ya puedes entrar con ella. Si tienes la app instalada en el móvil, ábrela y entra con la contraseña nueva.
        </p>
        {/* La sesión del enlace sigue abierta: entra directo, y las guardas llevan a cada persona a su sitio. */}
        <Button asChild className="w-full">
          <Link to={ROUTES.today} replace>
            Entrar en Táper
          </Link>
        </Button>
      </AuthNotice>
    )
  }

  return (
    <AuthShell>
      <PageHeader
        title="Pon una contraseña nueva"
        subtitle={<span className="wrap-anywhere">Para entrar con {state.email}.</span>}
      />
      <Card>
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
          <PasswordField
            label="Contraseña nueva"
            autoComplete="new-password"
            hint={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres.`}
            required
            errorId={error ? errorId : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error && (
            <p id={errorId} role="alert" className="text-body text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={saving} className="w-full">
            {saving ? 'Guardando…' : 'Guardar la contraseña'}
          </Button>
        </form>
      </Card>
    </AuthShell>
  )
}

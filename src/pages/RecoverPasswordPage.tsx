import { MailCheck } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { AuthNotice, AuthShell } from '@/components/AuthShell'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { authErrorMessage } from '@/lib/authErrors'
import { supabase } from '@/lib/supabase'
import { ROUTES } from '@/routes/paths'

// El mínimo entre dos correos a la misma persona que trae Supabase.
const RESEND_SECONDS = 60

// Segundos que faltan y cómo arrancar la cuenta. Va contra el reloj: al mirar el correo, el móvil para los temporizadores.
function useCountdown() {
  const [until, setUntil] = useState(0)
  const [now, setNow] = useState(0)
  const left = Math.max(0, Math.ceil((until - now) / 1000))

  const running = left > 0
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])

  const start = (seconds: number) => {
    const from = Date.now()
    setNow(from)
    setUntil(from + seconds * 1000)
  }
  return [left, start] as const
}

function BackToSignIn() {
  return (
    <Button asChild variant="link" className="w-full hover:no-underline">
      <Link to={ROUTES.signIn}>Volver a entrar</Link>
    </Button>
  )
}

export function RecoverPasswordPage() {
  const location = useLocation()
  const errorId = useId()
  const [email, setEmail] = useState<string>(location.state?.email ?? '')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [wait, startWait] = useCountdown()

  // El aviso es el mismo exista o no la cuenta: Supabase no da error si no existe.
  async function send(to: string) {
    setSending(true)
    setError(null)
    const { error: failure } = await supabase.auth.resetPasswordForEmail(to, {
      redirectTo: `${window.location.origin}${ROUTES.newPassword}`,
    })
    setSending(false)
    if (failure) return setError(authErrorMessage(failure))
    setSentTo(to)
    startWait(RESEND_SECONDS)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void send(email.trim())
  }

  const alert = error && (
    <p id={errorId} role="alert" className="text-body text-destructive">
      {error}
    </p>
  )

  if (sentTo) {
    return (
      <AuthNotice icon={MailCheck} title="Mira tu correo">
        <p className="text-muted-foreground wrap-anywhere">
          Si hay una cuenta con <strong className="font-[650] text-foreground">{sentTo}</strong>, te hemos enviado un enlace para
          poner otra contraseña.
        </p>
        <p className="text-muted-foreground">Vale una hora. Si no lo ves, mira en el correo no deseado.</p>
        {alert}
        <div className="flex flex-col gap-1">
          <Button type="button" variant="outline" className="w-full tabular-nums" disabled={sending || wait > 0} onClick={() => void send(sentTo)}>
            {sending ? 'Enviando…' : wait > 0 ? `Enviar otro en ${wait} s` : 'Enviar otro enlace'}
          </Button>
          <BackToSignIn />
        </div>
      </AuthNotice>
    )
  }

  return (
    <AuthShell>
      <PageHeader title="Recuperar la contraseña" subtitle="Te mandamos un enlace para poner otra." />
      <Card>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <Field
            label="Email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            hint="El que usas para entrar en Táper."
            errorId={error ? errorId : undefined}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {alert}
          <div className="flex flex-col gap-1">
            <Button type="submit" disabled={sending} className="w-full">
              {sending ? 'Enviando…' : 'Enviar el enlace'}
            </Button>
            <BackToSignIn />
          </div>
        </form>
      </Card>
    </AuthShell>
  )
}

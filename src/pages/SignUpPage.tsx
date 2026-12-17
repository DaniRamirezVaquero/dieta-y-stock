import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CredentialsForm } from './CredentialsForm'
import { authErrorMessage } from '@/lib/authErrors'
import { supabase } from '@/lib/supabase'
import { ROUTES } from '@/routes/paths'

const MIN_PASSWORD_LENGTH = 6

export function SignUpPage() {
  const navigate = useNavigate()
  const [pendingEmail, setPendingEmail] = useState<string | null>(null)
  const [resent, setResent] = useState(false)

  async function handleSubmit(email: string, password: string) {
    if (password.length < MIN_PASSWORD_LENGTH) {
      return `La contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`
    }
    const { data, error } = await supabase.auth.signUp({ email, password })
    if (error) return authErrorMessage(error)
    if (!data.session) {
      setPendingEmail(email)
      return null
    }
    await navigate(ROUTES.welcome, { replace: true })
    return null
  }

  async function resend() {
    if (!pendingEmail) return
    const { error } = await supabase.auth.resend({ type: 'signup', email: pendingEmail })
    setResent(!error)
  }

  return (
    <>
      <CredentialsForm
        title="Crear cuenta"
        subtitle="Con tu email y una contraseña."
        submitLabel="Crear cuenta"
        submittingLabel="Creando…"
        passwordAutoComplete="new-password"
        passwordHint={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres.`}
        footer={{ text: '¿Ya tienes cuenta?', linkLabel: 'Entra', to: ROUTES.signIn }}
        onSubmit={handleSubmit}
      />
      {pendingEmail && (
        <div className="mx-auto w-full max-w-[560px] px-4 pb-6">
          <Card role="status">
            <p className="text-body">Te hemos enviado un email para confirmar la cuenta.</p>
            <Button type="button" variant="outline" onClick={resend}>
              {resent ? 'Email reenviado' : 'Reenviar email'}
            </Button>
          </Card>
        </div>
      )}
    </>
  )
}

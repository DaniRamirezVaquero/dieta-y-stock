import { useLocation, useNavigate } from 'react-router'
import { authErrorMessage } from '@/lib/authErrors'
import { supabase } from '@/lib/supabase'
import { ROUTES } from '@/routes/paths'
import { CredentialsForm } from './CredentialsForm'

export function SignInPage() {
  const navigate = useNavigate()
  const location = useLocation()
  // Con su consulta: el enlace que trajo aquí (p. ej. ?vista=mia) sigue mandando tras entrar.
  const from = location.state?.from
  const destination: string = from ? `${from.pathname}${from.search ?? ''}${from.hash ?? ''}` : ROUTES.today

  async function handleSubmit(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return authErrorMessage(error)
    await navigate(destination, { replace: true })
    return null
  }

  return (
    <CredentialsForm
      title="Entrar"
      subtitle="Tu plan y tu despensa, donde los dejaste."
      submitLabel="Entrar"
      submittingLabel="Entrando…"
      passwordAutoComplete="current-password"
      footer={{ text: '¿No tienes cuenta?', linkLabel: 'Créala', to: ROUTES.signUp }}
      onSubmit={handleSubmit}
      onForgotPassword={(email) => void navigate(ROUTES.recoverPassword, { state: { email } })}
    />
  )
}

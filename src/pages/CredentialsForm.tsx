import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { AuthShell } from '@/components/AuthShell'
import { Field, PasswordField } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

type CredentialsFormProps = {
  title: string
  subtitle: string
  submitLabel: string
  submittingLabel: string
  passwordAutoComplete: 'current-password' | 'new-password'
  passwordHint?: string
  footer: { text: string; linkLabel: string; to: string }
  // Solo en «Entrar»: recibe el email que haya escrito.
  onForgotPassword?: (email: string) => void
  // Devuelve el texto del error, o null si todo ha ido bien.
  onSubmit: (email: string, password: string) => Promise<string | null>
}

export function CredentialsForm({
  title,
  subtitle,
  submitLabel,
  submittingLabel,
  passwordAutoComplete,
  passwordHint,
  footer,
  onSubmit,
  onForgotPassword,
}: CredentialsFormProps) {
  const errorId = useId()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    const message = await onSubmit(email.trim(), password)
    setError(message)
    setSubmitting(false)
  }

  const invalidId = error ? errorId : undefined

  return (
    <AuthShell>
      <PageHeader title={title} subtitle={subtitle} />
      <Card>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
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
            autoComplete={passwordAutoComplete}
            hint={passwordHint}
            required
            errorId={invalidId}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error && (
            <p id={errorId} role="alert" className="text-body text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-1">
            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? submittingLabel : submitLabel}
            </Button>
            {onForgotPassword && (
              <Button type="button" variant="link" className="w-full hover:no-underline" onClick={() => onForgotPassword(email.trim())}>
                He olvidado la contraseña
              </Button>
            )}
          </div>
        </form>
      </Card>
      <p className="pt-4 text-center text-body text-muted-foreground">
        {footer.text}{' '}
        <Link to={footer.to} className="font-[650] text-primary underline underline-offset-4">
          {footer.linkLabel}
        </Link>
      </p>
    </AuthShell>
  )
}

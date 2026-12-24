import { ArrowLeft, ChevronRight, DoorOpen, House } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BrandMark } from '@/components/BrandMark'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { authErrorMessage } from '@/lib/authErrors'
import { createHousehold, joinHousehold } from '@/lib/household'
import { ROUTES } from '@/routes/paths'

type Mode = 'create' | 'join'

const CHOICES = [
  { mode: 'create', title: 'Monto la casa', description: 'Eres quien lleva la dieta y la compra.', icon: House },
  { mode: 'join', title: 'Me invitan', description: 'Tienes el código que te ha pasado quien la monta.', icon: DoorOpen },
] as const

function ChoiceStep({ onChoose }: { onChoose: (mode: Mode) => void }) {
  return (
    <ul className="flex flex-col gap-2">
      {CHOICES.map(({ mode, title, description, icon: Icon }) => (
        <li key={mode}>
          <button
            type="button"
            onClick={() => onChoose(mode)}
            className="flex min-h-12 w-full items-center gap-3 rounded-card bg-card p-3.5 text-left shadow-recipiente outline-offset-2 transition-transform duration-200 ease-standard focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring active:scale-[.98] motion-reduce:transition-none dark:ring-1 dark:ring-border"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-inner bg-secondary">
              <Icon className="size-5" strokeWidth={1.9} aria-hidden />
            </span>
            <span className="flex flex-1 flex-col gap-0.5">
              <span className="text-section">{title}</span>
              <span className="text-body text-muted-foreground">{description}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  )
}

export function WelcomePage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const errorId = useId()
  const [mode, setMode] = useState<Mode | null>(null)
  const [houseName, setHouseName] = useState('')
  const [code, setCode] = useState('')
  const [memberName, setMemberName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (auth.status === 'signedIn' && auth.membership) {
    return <Navigate to={ROUTES.today} replace />
  }
  if (auth.status === 'signedIn' && auth.reader) return <Navigate to={ROUTES.reader} replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    const { error: failure } =
      mode === 'create'
        ? await createHousehold(houseName, memberName)
        : await joinHousehold(code, memberName)
    if (failure) {
      setError(authErrorMessage(failure))
      setSubmitting(false)
      return
    }
    await auth.refreshMembership()
    await navigate(ROUTES.today, { replace: true })
  }

  function chooseMode(next: Mode | null) {
    setMode(next)
    setError(null)
  }

  const invalidId = error ? errorId : undefined

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-4 pt-16 pb-6">
      <BrandMark />
      <PageHeader
        title={mode === null ? 'Tu casa' : mode === 'create' ? 'Monta tu casa' : 'Únete a una casa'}
        subtitle={mode === null ? 'Monta la tuya o únete a la de tu pareja.' : undefined}
      />
      {mode === null ? (
        <ChoiceStep onChoose={chooseMode} />
      ) : (
        <>
          <Button type="button" variant="ghost" className="-ml-4 self-start" onClick={() => chooseMode(null)}>
            <ArrowLeft strokeWidth={1.9} aria-hidden />
            Volver
          </Button>
          <Card className="mt-1">
            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              {mode === 'create' ? (
                <Field
                  label="Nombre de la casa"
                  required
                  maxLength={60}
                  errorId={invalidId}
                  value={houseName}
                  onChange={(event) => setHouseName(event.target.value)}
                />
              ) : (
                <Field
                  label="Código de la casa"
                  hint="Te lo pasa quien monta la casa, en la pestaña Más."
                  required
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  className="text-quantity"
                  errorId={invalidId}
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                />
              )}
              <Field
                label="Tu nombre"
                required
                maxLength={40}
                autoComplete="given-name"
                errorId={invalidId}
                value={memberName}
                onChange={(event) => setMemberName(event.target.value)}
              />
              {error && (
                <p id={errorId} role="alert" className="text-body text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" disabled={submitting} className="w-full">
                {mode === 'create' ? 'Crear mi casa' : 'Unirme'}
              </Button>
            </form>
          </Card>
        </>
      )}
      <div className="pt-4">
        <Button type="button" variant="ghost" className="-ml-4" onClick={() => void auth.signOut()}>
          Cerrar sesión
        </Button>
      </div>
    </main>
  )
}

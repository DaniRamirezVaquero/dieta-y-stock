import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/routes/paths'
import { useAuth } from './useAuth'

export function FullScreenSpinner() {
  return (
    <div
      aria-busy="true"
      className="flex min-h-dvh items-center justify-center gap-2 text-muted-foreground"
    >
      <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
      <span className="text-body">Cargando…</span>
    </div>
  )
}

function MembershipErrorScreen() {
  const { refreshMembership, signOut } = useAuth()
  const [retrying, setRetrying] = useState(false)

  async function retry() {
    setRetrying(true)
    await refreshMembership()
    setRetrying(false)
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col items-start justify-center gap-3 px-4">
      <p role="alert" className="text-body">
        No hemos podido cargar tus datos. Revisa la conexión e inténtalo de nuevo.
      </p>
      <Button type="button" disabled={retrying} onClick={() => void retry()}>
        {retrying ? 'Reintentando…' : 'Reintentar'}
      </Button>
      <Button type="button" variant="ghost" className="-ml-4" onClick={() => void signOut()}>
        Cerrar sesión
      </Button>
    </main>
  )
}

export function RequireAuth() {
  const auth = useAuth()
  const location = useLocation()
  // Tras cerrar sesión desde dentro no se guarda la pantalla: quien entre después empieza en «Hoy».
  const [hadSession, setHadSession] = useState(false)
  if (auth.status === 'signedIn' && !hadSession) setHadSession(true)

  if (auth.status === 'loading') return <FullScreenSpinner />
  if (auth.status === 'signedOut') {
    return <Navigate to={ROUTES.signIn} replace state={hadSession ? null : { from: location }} />
  }
  if (auth.status === 'membershipError') return <MembershipErrorScreen />
  return <Outlet />
}

export function RequireHousehold() {
  const auth = useAuth()

  if (auth.status !== 'signedIn' || !auth.membership) {
    // El nutricionista no tiene casa: va a su vista, nunca a «Tu casa».
    return <Navigate to={auth.status === 'signedIn' && auth.reader ? ROUTES.reader : ROUTES.welcome} replace />
  }
  return <Outlet />
}

export function RequireAdmin() {
  const auth = useAuth()

  if (auth.status !== 'signedIn' || auth.membership?.role !== 'admin') {
    return <Navigate to={ROUTES.more} replace />
  }
  return <Outlet />
}

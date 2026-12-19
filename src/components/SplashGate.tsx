import { useEffect } from 'react'
import { useAuth } from '@/auth/useAuth'
import { dismissSplash, dismissSplashWhenReady } from '@/lib/splash'

// Si la sesión no se resuelve (red caída), la pantalla de carga se retira igual: debajo está el «Cargando…» de la app.
const MAX_SPLASH_MS = 10_000

// Retira la pantalla de carga de index.html cuando la sesión ya está resuelta y la pantalla de debajo ha dejado de cargar.
export function SplashGate() {
  const { status } = useAuth()

  useEffect(() => {
    if (status !== 'loading') return dismissSplashWhenReady()
  }, [status])

  useEffect(() => {
    const timer = window.setTimeout(dismissSplash, MAX_SPLASH_MS)
    return () => window.clearTimeout(timer)
  }, [])

  return null
}

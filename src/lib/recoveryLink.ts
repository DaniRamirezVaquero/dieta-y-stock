// El enlace del correo de «recuperar contraseña» trae lo suyo en el hash, y supabase-js lo consume al crear el
// cliente: este módulo lo lee antes (lo importa `supabase.ts`). Vale también si Supabase, sin la URL en su lista
// permitida, manda a la raíz en vez de a /recuperar/nueva.
import { ROUTES } from '@/routes/paths'

export type RecoveryLink = 'recovery' | 'expired' | null

export function readRecoveryLink(href: string): RecoveryLink {
  const url = new URL(href)
  const hash = new URLSearchParams(url.hash.slice(1))
  const errorCode = hash.get('error_code')
  if (errorCode === 'otp_expired' || (errorCode && url.pathname === ROUTES.newPassword)) return 'expired'
  return hash.get('type') === 'recovery' ? 'recovery' : null
}

let pending = readRecoveryLink(window.location.href)

export const recoveryLink = (): RecoveryLink => pending

// La pantalla de la contraseña nueva ya lo ha recogido: no vuelve a llevar hasta ella.
export function forgetRecoveryLink(): void {
  pending = null
}

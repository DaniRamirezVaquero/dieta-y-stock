import type { Membership } from '@/lib/household'

// Copia en el móvil de la casa de quien tiene la sesión: al abrir, la pantalla empieza a cargar sin esperar a esta
// consulta, que se repite por detrás. No da acceso a nada: los datos los filtra RLS.
const KEY = 'taper:casa'

const isMembership = (raw: unknown): raw is Membership => {
  if (typeof raw !== 'object' || raw === null) return false
  const value = raw as Record<string, unknown>
  return (
    typeof value.householdId === 'string' &&
    typeof value.householdName === 'string' &&
    typeof value.displayName === 'string' &&
    (value.role === 'admin' || value.role === 'viewer')
  )
}

export function readMembership(): { userId: string; membership: Membership } | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { userId?: unknown; membership?: unknown } | null
    return raw && typeof raw.userId === 'string' && isMembership(raw.membership) ? { userId: raw.userId, membership: raw.membership } : null
  } catch {
    return null
  }
}

// `null` = ya no tiene casa.
export function rememberMembership(userId: string, membership: Membership | null): void {
  if (!membership) return forgetMembership()
  try {
    localStorage.setItem(KEY, JSON.stringify({ userId, membership }))
  } catch {
    // Sin almacenamiento: se consulta en cada apertura, como siempre.
  }
}

export function forgetMembership(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Sin almacenamiento no hay nada que borrar.
  }
}

import type { Session } from '@supabase/supabase-js'
import { createContext } from 'react'
import type { Membership } from '@/lib/household'
import type { ReaderAccess } from '@/lib/reader'

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  // La sesión existe pero no se ha podido saber si pertenece a una casa.
  | { status: 'membershipError'; session: Session }
  // `reader`: sin casa, a quién ve como nutricionista (fase 59).
  | { status: 'signedIn'; session: Session; membership: Membership | null; reader?: ReaderAccess | null }

export type AuthContextValue = AuthState & {
  refreshMembership: () => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

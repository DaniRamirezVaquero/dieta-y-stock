import type { Session } from '@supabase/supabase-js'
import { createContext } from 'react'
import type { Membership } from '@/lib/household'

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  // La sesión existe pero no se ha podido saber si pertenece a una casa.
  | { status: 'membershipError'; session: Session }
  | { status: 'signedIn'; session: Session; membership: Membership | null }

export type AuthContextValue = AuthState & {
  refreshMembership: () => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { fetchMyMembership, type Membership } from '@/lib/household'
import { fetchMyReaderAccess, type ReaderAccess } from '@/lib/reader'
import { releaseThisDevice } from '@/lib/notifications'
import { supabase } from '@/lib/supabase'
import { AuthContext, type AuthContextValue } from './authContext'

type SessionState = Session | null | undefined // undefined = aún cargando
type MembershipState = { userId: string; membership: Membership | null; reader: ReaderAccess | null; failed: boolean } | null

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>(undefined)
  const [loaded, setLoaded] = useState<MembershipState>(null)
  const userId = session?.user.id

  useEffect(() => {
    let ignore = false
    supabase.auth.getSession().then(({ data }) => {
      if (!ignore) setSession(data.session)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
    })
    return () => {
      ignore = true
      data.subscription.unsubscribe()
    }
  }, [])

  // Solo vale la última carga: una lenta y antigua no puede pisar a la de `refreshMembership`.
  const lastLoad = useRef(0)
  const loadMembership = useCallback(async (id: string, isStale: () => boolean) => {
    const current = ++lastLoad.current
    const { data, error } = await fetchMyMembership(id)
    // Quien no tiene casa puede ser el nutricionista de alguien.
    const access = error || data ? null : await fetchMyReaderAccess()
    if (!isStale() && current === lastLoad.current) setLoaded({ userId: id, membership: data, reader: access?.data ?? null, failed: error !== null || Boolean(access?.error) })
  }, [])

  useEffect(() => {
    if (!userId) return
    let ignore = false
    void loadMembership(userId, () => ignore)
    return () => {
      ignore = true
    }
  }, [userId, loadMembership])

  const refreshMembership = useCallback(async () => {
    if (userId) await loadMembership(userId, () => false)
  }, [userId, loadMembership])

  const signOut = useCallback(async () => {
    // Antes de cerrar: la sesión aún vale para borrar la suscripción de este móvil.
    await releaseThisDevice()
    await supabase.auth.signOut()
  }, [])

  const value = useMemo<AuthContextValue>(() => {
    const actions = { refreshMembership, signOut }
    if (session === undefined) return { status: 'loading', ...actions }
    if (session === null) return { status: 'signedOut', ...actions }
    if (loaded?.userId !== session.user.id) return { status: 'loading', ...actions }
    if (loaded.failed) return { status: 'membershipError', session, ...actions }
    return { status: 'signedIn', session, membership: loaded.membership, reader: loaded.reader, ...actions }
  }, [session, loaded, refreshMembership, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

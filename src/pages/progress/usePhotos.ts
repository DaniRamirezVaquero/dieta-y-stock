import { useCallback, useEffect, useState } from 'react'
import { fetchPhotos } from '@/lib/progressPhotosData'
import type { ProgressPhoto } from '@/lib/progressPhotos'

export type PhotosState = { status: 'idle' | 'loading' | 'failed' } | { status: 'ready'; photos: ProgressPhoto[] }

// Las fotos de la propia persona. `enabled` es false para la de otra persona: la RLS no las deja ver ni al admin, así
// que ni se piden. Si la tabla aún no existe (la migración llega unos minutos tarde), queda en «failed» y la pantalla sigue.
export function usePhotos(householdId: string | undefined, userId: string, enabled: boolean) {
  const [state, setState] = useState<PhotosState>({ status: enabled ? 'loading' : 'idle' })

  useEffect(() => {
    if (!householdId || !enabled) return
    let ignore = false
    fetchPhotos(householdId, userId)
      .then((result) => ({ status: result.error ? ('failed' as const) : ('ready' as const), photos: result.data ?? [] }))
      .catch(() => ({ status: 'failed' as const, photos: [] }))
      .then((outcome) => {
        if (!ignore) setState(outcome.status === 'failed' ? { status: 'failed' } : { status: 'ready', photos: outcome.photos })
      })
    return () => {
      ignore = true
    }
  }, [householdId, userId, enabled])

  const change = useCallback((update: (current: ProgressPhoto[]) => ProgressPhoto[]) => {
    setState((current) => (current.status === 'ready' ? { status: 'ready', photos: update(current.photos) } : current))
  }, [])

  return { state, change }
}

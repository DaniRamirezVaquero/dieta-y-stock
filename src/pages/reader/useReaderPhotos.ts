import { useCallback, useEffect, useState } from 'react'
import { fetchReaderPhotos } from '@/lib/reader'
import type { ReaderPhoto } from '@/lib/readerReport'

export type ReaderPhotosState = {
  status: 'idle' | 'loading' | 'failed' | 'ready'
  photos: ReaderPhoto[]
  // Al fallar una imagen: su dirección habrá caducado y se piden otras.
  reload: () => void
}

// Las fotos se piden la primera vez que hacen falta (al abrir «Fotos»), no con el resto del informe.
export function useReaderPhotos(linkId: string, wanted: boolean): ReaderPhotosState {
  const [state, setState] = useState<{ status: 'loading' | 'failed' | 'ready'; photos: ReaderPhoto[] } | null>(null)
  const [round, setRound] = useState(0)

  useEffect(() => {
    if (!wanted) return
    let ignore = false
    void fetchReaderPhotos(linkId).then(({ data, error }) => {
      if (!ignore) setState(error ? { status: 'failed', photos: [] } : { status: 'ready', photos: data })
    })
    return () => {
      ignore = true
    }
  }, [linkId, wanted, round])

  const reload = useCallback(() => {
    setState(null)
    setRound((value) => value + 1)
  }, [])
  return { status: state?.status ?? (wanted ? 'loading' : 'idle'), photos: state?.photos ?? [], reload }
}

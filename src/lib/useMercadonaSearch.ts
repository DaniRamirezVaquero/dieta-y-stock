import { useEffect, useState } from 'react'
import { searchMercadonaProducts } from '@/lib/mercadona'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'

const DEBOUNCE_MS = 300
const MIN_QUERY_LENGTH = 2
const NO_PRODUCTS: MercadonaProduct[] = []

export type MercadonaSearch = {
  status: 'idle' | 'searching' | 'done' | 'error'
  products: MercadonaProduct[]
}

// Cada respuesta sabe a qué consulta pertenece: al cambiar el texto, lo que llega de la anterior se descarta.
type Remote = { forQuery: string; products: MercadonaProduct[] | null }

// Búsqueda en la copia de Mercadona al ritmo de lo que se escribe. Con menos de 2 caracteres no se busca.
export function useMercadonaSearch(query: string, enabled = true): MercadonaSearch {
  const trimmed = query.trim()
  const active = enabled && trimmed.length >= MIN_QUERY_LENGTH
  const [remote, setRemote] = useState<Remote | null>(null)

  useEffect(() => {
    if (!active) return
    let ignore = false
    const timer = setTimeout(async () => {
      const result = await searchMercadonaProducts(trimmed).catch(() => null)
      if (!ignore) setRemote({ forQuery: trimmed, products: result && !result.error ? result.data : null })
    }, DEBOUNCE_MS)
    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [active, trimmed])

  if (!active) return { status: 'idle', products: NO_PRODUCTS }
  if (remote?.forQuery !== trimmed) return { status: 'searching', products: NO_PRODUCTS }
  if (remote.products === null) return { status: 'error', products: NO_PRODUCTS }
  return { status: 'done', products: remote.products }
}

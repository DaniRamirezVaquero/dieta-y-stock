import { useEffect, useState } from 'react'
import { searchMercadonaProducts, type MercadonaSearchScope } from '@/lib/mercadona'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'

const DEBOUNCE_MS = 300
const MIN_QUERY_LENGTH = 2
const NO_PRODUCTS: MercadonaProduct[] = []

export type MercadonaSearch = {
  status: 'idle' | 'searching' | 'done' | 'error'
  products: MercadonaProduct[]
}

// Cada respuesta sabe a qué consulta y ámbito pertenece: al cambiar el texto, lo que llega de la anterior se descarta.
type Remote = { forQuery: string; scope: MercadonaSearchScope; products: MercadonaProduct[] | null }

// Búsqueda en la copia de Mercadona al ritmo de lo que se escribe. Con menos de 2 caracteres no se busca.
// Sin ámbito, solo comida: la lista de la compra y el ticket piden 'all' (también casa).
export function useMercadonaSearch(query: string, enabled = true, scope: MercadonaSearchScope = 'food'): MercadonaSearch {
  const trimmed = query.trim()
  const active = enabled && trimmed.length >= MIN_QUERY_LENGTH
  const [remote, setRemote] = useState<Remote | null>(null)

  useEffect(() => {
    if (!active) return
    let ignore = false
    const timer = setTimeout(async () => {
      const result = await searchMercadonaProducts(trimmed, scope).catch(() => null)
      if (!ignore) setRemote({ forQuery: trimmed, scope, products: result && !result.error ? result.data : null })
    }, DEBOUNCE_MS)
    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [active, trimmed, scope])

  if (!active) return { status: 'idle', products: NO_PRODUCTS }
  if (remote?.forQuery !== trimmed || remote.scope !== scope) return { status: 'searching', products: NO_PRODUCTS }
  if (remote.products === null) return { status: 'error', products: NO_PRODUCTS }
  return { status: 'done', products: remote.products }
}

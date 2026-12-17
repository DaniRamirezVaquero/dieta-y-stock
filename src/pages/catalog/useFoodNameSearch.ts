import { useMemo } from 'react'
import { lookalikeFoods, type LookalikeResult } from '@/lib/lookalikeFoods'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { useMercadonaSearch } from '@/lib/useMercadonaSearch'
import type { NamedFood } from './useHouseholdFoods'

const MIN_QUERY_LENGTH = 2
const NO_OWN: LookalikeResult<NamedFood> = { exact: null, similar: [] }

export type FoodNameSearch = {
  query: string
  status: 'idle' | 'searching' | 'done' | 'error'
  own: LookalikeResult<NamedFood>
  products: MercadonaProduct[]
  // La búsqueda de la consulta actual ha terminado sin alimentos propios ni productos (si Mercadona falla, solo cuentan los propios).
  empty: boolean
}

export type FoodNameSearchOptions = { excludeId?: string; enabled?: boolean }

// Buscador único del nombre de un alimento nuevo: alimentos propios parecidos (al instante) y productos de Mercadona (con debounce).
export function useFoodNameSearch(name: string, foods: readonly NamedFood[], options: FoodNameSearchOptions = {}): FoodNameSearch {
  const { excludeId, enabled = true } = options
  const query = name.trim()
  const active = enabled && query.length >= MIN_QUERY_LENGTH
  const { status, products } = useMercadonaSearch(query, enabled)

  const own = useMemo(() => (active ? lookalikeFoods(name, foods, { excludeId }) : NO_OWN), [active, name, foods, excludeId])

  const noOwn = own.exact === null && own.similar.length === 0
  return { query, status: active ? status : 'idle', own, products, empty: (status === 'done' || status === 'error') && noOwn && products.length === 0 }
}

import { Search } from 'lucide-react'
import { useRef, useState } from 'react'
import { Field } from '@/components/Field'
import { ProductRows, ProductSkeleton } from '@/components/ProductRows'
import { Button } from '@/components/ui/button'
import type { MercadonaSearchScope } from '@/lib/mercadona'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { useMercadonaSearch } from '@/lib/useMercadonaSearch'

const SEARCH_ERROR = 'No hemos podido buscar. Vuelve a intentarlo.'

type MercadonaPickerProps = {
  // Propuestas ya calculadas (las de una línea del ticket); vacío en la ficha del alimento.
  suggestions: readonly MercadonaProduct[]
  selectedId: string | null
  onChoose: (product: MercadonaProduct) => void
  initialQuery?: string
  // Nombre accesible de las listas (varias filas del ticket pueden estar abiertas a la vez).
  label?: string
  // Ámbito de la búsqueda: comida por defecto (ficha de alimento); el ticket pide 'all'.
  scope?: MercadonaSearchScope
}

// Propuestas y buscador en línea (sin modal). Con propuestas, el buscador queda tras «Buscar otro producto»; sin ellas
// (la ficha del alimento, una línea sin parecido) aparece directamente. La búsqueda espera DEBOUNCE_MS y descarta
// respuestas viejas; mientras llega la nueva no se enseñan ni se pueden pulsar los resultados de la anterior.
export function MercadonaPicker({ suggestions, selectedId, onChoose, initialQuery = '', label = 'Productos', scope = 'food' }: MercadonaPickerProps) {
  const [query, setQuery] = useState(initialQuery)
  const [searchOpen, setSearchOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const showField = suggestions.length === 0 || searchOpen
  const { status, products } = useMercadonaSearch(query, showField, scope)

  function openSearch() {
    setSearchOpen(true)
    // El campo aún no existe en este render: el foco se pide cuando ya está pintado.
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  return (
    <div className="flex flex-col gap-2">
      {suggestions.length > 0 && (
        <ProductRows products={suggestions} selectedId={selectedId} onChoose={onChoose} label={`${label} propuestos`} />
      )}
      {!showField && (
        <Button type="button" variant="outline" className="self-start" onClick={openSearch}>
          <Search className="size-5" strokeWidth={1.9} aria-hidden />
          Buscar otro producto
        </Button>
      )}
      {showField && (
        <>
          <Field
            ref={inputRef}
            label="Buscar en Mercadona"
            type="search"
            inputMode="search"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {status === 'searching' && <ProductSkeleton />}
          <div aria-live="polite" className="empty:hidden">
            {status === 'error' && (
              <p role="alert" className="text-body text-destructive">
                {SEARCH_ERROR}
              </p>
            )}
            {status === 'done' && products.length === 0 && <p className="text-body text-muted-foreground">Sin resultados</p>}
          </div>
          {products.length > 0 && <ProductRows products={products} selectedId={selectedId} onChoose={onChoose} label={`${label} encontrados`} />}
        </>
      )}
    </div>
  )
}

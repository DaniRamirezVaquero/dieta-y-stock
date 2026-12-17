import { Check, Plus } from 'lucide-react'
import { MoreButton } from '@/components/MoreButton'
import { ProductThumb } from '@/components/ProductThumb'
import { useShowMore } from '@/components/useShowMore'
import { VISIBLE_PRODUCTS, productFormatText, type MercadonaProduct } from '@/lib/mercadonaFormat'

const THUMB_SIZE = 44

type ProductRowsProps = {
  products: readonly MercadonaProduct[]
  onChoose: (product: MercadonaProduct) => void
  // Nombre accesible de la lista.
  label: string
  // «check»: se elige y queda marcado; «plus»: tocarlo crea algo que aún no se tiene.
  trailing?: 'check' | 'plus'
  selectedId?: string | null
  limit?: number
}

// Filas de producto de Mercadona (foto, nombre y formato), recortadas a `limit` con «Ver N más».
export function ProductRows({ products, onChoose, label, trailing = 'check', selectedId = null, limit = VISIBLE_PRODUCTS }: ProductRowsProps) {
  const { shown, hidden, listRef, showAll } = useShowMore(products, limit, products.map((product) => product.id).join())
  return (
    <div className="flex flex-col gap-1">
      <ul ref={listRef} aria-label={label} className="flex flex-col">
        {shown.map((product) => {
          const selected = product.id === selectedId
          const format = productFormatText(product)
          return (
            <li key={product.id}>
              {/* El aria-label separa nombre y formato, que visualmente van en dos líneas. */}
              <button
                type="button"
                aria-label={format ? `${product.name}, ${format}` : product.name}
                aria-pressed={trailing === 'check' ? selected : undefined}
                onClick={() => onChoose(product)}
                className={`flex min-h-14 w-full items-center gap-3 rounded-inner px-2 py-1.5 text-left focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring ${selected ? 'bg-muted ring-2 ring-ring ring-inset' : ''}`}
              >
                <ProductThumb url={product.thumbnailUrl} size={THUMB_SIZE} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-body leading-tight font-semibold">{product.name}</span>
                  <span className="text-[13px] leading-tight tabular-nums text-muted-foreground">{format}</span>
                </span>
                {trailing === 'plus' && <Plus className="size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />}
                {trailing === 'check' && selected && <Check className="size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />}
              </button>
            </li>
          )
        })}
      </ul>
      {hidden > 0 && <MoreButton count={hidden} onClick={showAll} />}
    </div>
  )
}

// Dos filas grises mientras llega la búsqueda: la lista no salta de golpe.
export function ProductSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-1">
      <span className="sr-only">Buscando productos…</span>
      {[0, 1].map((row) => (
        <div key={row} aria-hidden className="mx-2 h-11 animate-pulse rounded-inner bg-muted motion-reduce:animate-none" />
      ))}
    </div>
  )
}

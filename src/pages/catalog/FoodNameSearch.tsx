import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { MoreButton } from '@/components/MoreButton'
import { ProductRows, ProductSkeleton } from '@/components/ProductRows'
import { Button } from '@/components/ui/button'
import { searchSummary } from '@/lib/foodNameSearch'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import type { FoodNameSearch as Search } from './useFoodNameSearch'
import type { NamedFood } from './useHouseholdFoods'

export type FoodNameSearchProps = {
  search: Search
  onChooseProduct: (product: MercadonaProduct) => void
  onManual: () => void
  // Con él, cada alimento propio es un enlace a su ficha; sin él, solo texto.
  linkTo?: (id: string) => string
}

// Parecidos propios visibles antes de «Ver N más»: solo avisan de un posible duplicado, no deben tapar Mercadona.
const VISIBLE_SIMILAR = 3

const ROW =
  'flex min-h-12 w-full items-center rounded-inner p-2 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring'

function OwnFood({ food, linkTo, exact }: { food: NamedFood; linkTo?: (id: string) => string; exact: boolean }) {
  const label = exact ? `Ya tienes «${food.name}»` : food.name
  const text = linkTo ? (
    <Link to={linkTo(food.id)} aria-label={`Abrir «${food.name}»`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
      {label}
    </Link>
  ) : (
    <span className="font-semibold">{label}</span>
  )
  if (exact) return <li className="rounded-card bg-warning-soft p-3 text-body text-warning-foreground">{text}</li>
  return <li className={`${ROW} text-body ${linkTo ? 'py-0.5' : ''}`}>{text}</li>
}

// Resultados bajo el campo «Nombre» de un alimento nuevo, con la intención de crear: el duplicado exacto avisa arriba,
// Mercadona es el resultado principal, lo parecido que ya tienes va después y acotado, y «Crear a mano» queda fijo
// abajo, a la vista aunque haya muchos resultados. Presentacional: la búsqueda vive en useFoodNameSearch.
export function FoodNameSearch({ search, onChooseProduct, onManual, linkTo }: FoodNameSearchProps) {
  const [expandedFor, setExpandedFor] = useState<string | null>(null)
  const { status, own, products, query } = search
  if (status === 'idle') return null
  const similarKey = own.similar.map((food) => food.id).join()
  const similar = expandedFor === similarKey ? own.similar : own.similar.slice(0, VISIBLE_SIMILAR)
  const summary = status === 'searching' ? '' : searchSummary(own.similar.length + (own.exact ? 1 : 0), products.length)

  return (
    <div className="flex flex-col gap-3">
      <div aria-live="polite" className="sr-only">
        {summary}
      </div>
      {own.exact && (
        <ul>
          <OwnFood food={own.exact} linkTo={linkTo} exact />
        </ul>
      )}
      {status === 'searching' && <ProductSkeleton />}
      {products.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="text-body font-semibold text-muted-foreground">En Mercadona</h3>
          <ProductRows products={products} onChoose={onChooseProduct} label="En Mercadona" trailing="plus" />
        </section>
      )}
      {status === 'error' && <p className="text-body text-destructive">No hemos podido buscar en Mercadona. Puedes crearlo a mano.</p>}
      {own.similar.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="text-body font-semibold text-muted-foreground">Parecidos que ya tienes</h3>
          <ul className="flex flex-col gap-1">
            {similar.map((food) => (
              <OwnFood key={food.id} food={food} linkTo={linkTo} exact={false} />
            ))}
          </ul>
          {own.similar.length > similar.length && (
            <MoreButton count={own.similar.length - similar.length} onClick={() => setExpandedFor(similarKey)} />
          )}
        </section>
      )}
      {/* Pie fijo sobre la barra de navegación, como el de FoodSearchSelect; con el teclado abierto (poca altura) no se fija. */}
      <div className="sticky bottom-[calc(6rem+env(safe-area-inset-bottom))] z-10 -mx-1 bg-background px-1 py-2 [@media(max-height:500px)]:static">
        <Button type="button" variant="outline" className="min-h-11" onClick={onManual}>
          <Pencil className="size-5" strokeWidth={1.9} aria-hidden />
          Crear «{query}» a mano
        </Button>
      </div>
    </div>
  )
}

import { Pencil } from 'lucide-react'
import { Link } from 'react-router'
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

const ROW =
  'flex min-h-12 w-full items-center rounded-inner p-2 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring'

function OwnFood({ food, linkTo, exact }: { food: NamedFood; linkTo?: (id: string) => string; exact: boolean }) {
  const label = exact ? `Ya tienes «${food.name}»` : food.name
  const text = linkTo ? (
    <Link to={linkTo(food.id)} aria-label={`Abrir «${food.name}»`} className="font-semibold underline underline-offset-2">
      {label}
    </Link>
  ) : (
    <span className="font-semibold">{label}</span>
  )
  if (exact) return <li className="rounded-card bg-warning-soft p-3 text-body text-warning-foreground">{text}</li>
  return <li className={`${ROW} text-body`}>{text}</li>
}

// Resultados bajo el campo «Nombre» de un alimento nuevo: los tuyos, los de Mercadona y, siempre, crearlo a mano.
// Presentacional: la búsqueda vive en useFoodNameSearch.
export function FoodNameSearch({ search, onChooseProduct, onManual, linkTo }: FoodNameSearchProps) {
  const { status, own, products, query } = search
  if (status === 'idle') return null
  const ownFoods = [...(own.exact ? [own.exact] : []), ...own.similar]
  const summary = status === 'searching' ? '' : searchSummary(ownFoods.length, products.length)

  return (
    <div className="flex flex-col gap-3">
      <div aria-live="polite" className="sr-only">
        {summary}
      </div>
      {ownFoods.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="text-body font-semibold text-muted-foreground">Tus alimentos</h3>
          <ul className="flex flex-col gap-1">
            {ownFoods.map((food) => (
              <OwnFood key={food.id} food={food} linkTo={linkTo} exact={food.id === own.exact?.id} />
            ))}
          </ul>
        </section>
      )}
      {status === 'searching' && <ProductSkeleton />}
      {products.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="text-body font-semibold text-muted-foreground">En Mercadona</h3>
          <ProductRows products={products} onChoose={onChooseProduct} label="En Mercadona" trailing="plus" />
        </section>
      )}
      {status === 'error' && <p className="text-body text-destructive">No hemos podido buscar en Mercadona. Puedes crearlo a mano.</p>}
      <Button type="button" variant="outline" className="min-h-11 self-start" onClick={onManual}>
        <Pencil className="size-5" strokeWidth={1.9} aria-hidden />
        Crear «{query}» a mano
      </Button>
    </div>
  )
}

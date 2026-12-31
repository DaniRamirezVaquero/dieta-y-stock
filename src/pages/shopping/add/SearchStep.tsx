import { House, Pencil, Plus } from 'lucide-react'
import { useMemo } from 'react'
import { Field } from '@/components/Field'
import { ProductRows, ProductSkeleton } from '@/components/ProductRows'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { matchFoods } from '@/lib/foodAppearances'
import { foodKey } from '@/lib/foodNames'
import type { Food } from '@/lib/foods'
import { formatWanted } from '@/lib/householdUnits'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { formatNumber } from '@/lib/nutrition'
import { parseQuantityQuery, type QuantityQuery } from '@/lib/quantityQuery'
import { useMercadonaSearch } from '@/lib/useMercadonaSearch'

const VISIBLE_OWN = 4

// «2 packs» (o «2» si no hay unidad reconocida) para mostrarlo junto a lo buscado.
function parsedAmountText({ quantity, unit }: QuantityQuery): string | null {
  if (quantity === null) return null
  return unit === null ? formatNumber(quantity, 2) : formatWanted({ quantity, unit })
}

type SearchStepProps = {
  text: string
  onText: (text: string) => void
  // Todos los alimentos de la casa, con los productos de casa.
  foods: readonly Food[]
  busy: boolean
  // Un producto de casa que ya existe: se apunta de nuevo en la lista.
  onHouseItem: (food: Food, parsed: QuantityQuery) => void
  onFood: (food: Food) => void
  onProduct: (product: MercadonaProduct, parsed: QuantityQuery) => void
  onManual: (parsed: QuantityQuery) => void
}

// El buscador del «+»: lo de casa que ya existe arriba, luego tus alimentos y Mercadona, y «Crear a mano» salvo que ya lo tengas.
export function SearchStep({ text, onText, foods, busy, onHouseItem, onFood, onProduct, onManual }: SearchStepProps) {
  const parsed = useMemo(() => parseQuantityQuery(text), [text])
  const query = parsed.query
  // Añadir a la lista vale para comida y para casa (papel higiénico, detergente…): ámbito 'all'.
  const { status, products } = useMercadonaSearch(query, true, 'all')
  // Con el mismo nombre que algo que ya tienes (misma clave que la ficha y la importación) no se ofrece crearlo:
  // ese va el primero, aunque lo escrito sea su plural y el filtro por palabras no lo encuentre (issue 311).
  const same = useMemo(() => (query === '' ? [] : foods.filter((food) => foodKey(food.name) === foodKey(query))), [foods, query])
  const own = useMemo(() => (query === '' ? [] : [...new Set([...same, ...matchFoods(foods, query)])]), [foods, query, same])
  const catalogFirst = same.length > 0 && same.every((food) => !food.household)
  const canCreate = query !== '' && same.length === 0
  const house = own.filter((food) => food.household).slice(0, VISIBLE_OWN)
  const catalog = own.filter((food) => !food.household).slice(0, VISIBLE_OWN)
  const amount = parsedAmountText(parsed)

  const houseSection = house.length > 0 && (
    <section className="flex flex-col gap-1">
      <h3 className="text-label text-muted-foreground">En casa</h3>
      <ul aria-label="En casa" className="flex flex-col">
        {house.map((food, index) => (
          <li key={food.id}>
            <button
              type="button"
              disabled={busy}
              aria-label={`Añadir ${food.name} a la lista`}
              onClick={() => onHouseItem(food, parsed)}
              className={`flex min-h-14 w-full items-center gap-3 rounded-inner px-2 py-1.5 text-left focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring ${index === 0 && !catalogFirst ? 'bg-primary/15' : ''}`}
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-inner bg-secondary text-muted-foreground">
                <House className="size-5" strokeWidth={1.9} aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="line-clamp-2 break-words text-body leading-tight font-semibold">{food.name}</span>
                <span className="text-label font-normal text-muted-foreground">Producto de casa</span>
              </span>
              <Plus className="size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
  const catalogSection = catalog.length > 0 && (
    <section className="flex flex-col gap-1">
      <h3 className="text-label text-muted-foreground">Tus alimentos</h3>
      <ul aria-label="Tus alimentos" className="flex flex-col">
        {catalog.map((food) => (
          <li key={food.id}>
            <button
              type="button"
              aria-label={`Elegir ${food.name}`}
              onClick={() => onFood(food)}
              className="flex min-h-12 w-full items-center gap-3 rounded-inner px-2 py-1.5 text-left focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
            >
              <span className="line-clamp-2 min-w-0 flex-1 break-words text-body leading-tight font-semibold">{food.name}</span>
              <Plus className="size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )

  return (
    <>
      <Field
        label="Buscar"
        type="search"
        inputMode="search"
        autoComplete="off"
        enterKeyHint="search"
        placeholder="Agua, 2 packs de agua, lejía…"
        value={text}
        onChange={(event) => onText(event.target.value)}
      />
      {amount && (
        <p className="-mt-1 flex flex-wrap items-center gap-1.5 text-label font-normal text-muted-foreground">
          <Badge className="tabular-nums">Cantidad: {amount}</Badge>
          <span>· buscando</span>
          <Badge className="max-w-full">
            <span className="truncate">{query}</span>
          </Badge>
        </p>
      )}
      <div aria-busy={busy} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain">
        {catalogFirst ? catalogSection : houseSection}
        {catalogFirst ? houseSection : catalogSection}
        {status === 'searching' && <ProductSkeleton />}
        {products.length > 0 && (
          <section className="flex flex-col gap-1">
            <h3 className="text-label text-muted-foreground">En Mercadona</h3>
            <ProductRows products={products} onChoose={(product) => onProduct(product, parsed)} label="En Mercadona" trailing="plus" limit={3} />
          </section>
        )}
        <div aria-live="polite" className="empty:hidden">
          {status === 'error' && <p className="text-body text-destructive">No hemos podido buscar en Mercadona.{canCreate && ' Puedes crearlo a mano.'}</p>}
          {query === '' && <p className="text-body text-muted-foreground">Escribe lo que quieres añadir. Con «2 packs de agua» ya se apunta la cantidad.</p>}
        </div>
      </div>
      {canCreate && (
        <div className="border-t border-border pt-2">
          <Button type="button" variant="ghost" className="h-auto min-h-12 w-full justify-start gap-2.5 py-2 text-left whitespace-normal text-primary" onClick={() => onManual(parsed)}>
            <Pencil className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
            <span className="min-w-0 break-words">
              Crear «{query}» a mano{amount ? ` · ${amount}` : ''}
              <span className="block text-label font-normal text-muted-foreground">Alimento u otra cosa de casa: lo eliges ahora</span>
            </span>
          </Button>
        </div>
      )}
    </>
  )
}

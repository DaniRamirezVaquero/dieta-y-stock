import { Plus, UtensilsCrossed } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ProductRows, ProductSkeleton } from '@/components/ProductRows'
import { ProductThumb } from '@/components/ProductThumb'
import { SearchSelect } from '@/components/SearchSelect'
import { foodProducts } from '@/lib/foodProducts'
import type { Food } from '@/lib/foods'
import { VISIBLE_PRODUCTS, type MercadonaProduct } from '@/lib/mercadonaFormat'
import { labelOfValue, type SearchOption } from '@/lib/optionSearch'
import type { FoodPrefill } from '@/lib/productDraft'
import { STORE_ICON } from '@/lib/storeIcons'
import { matchesQuery, sentenceCase } from '@/lib/text'
import { useMercadonaSearch, type MercadonaSearch } from '@/lib/useMercadonaSearch'

const CREATE_FOOD = '__create__'
const OWN_GROUP = 'Tus alimentos'
const MIN_SEARCH_LENGTH = 2
// Menos que de Mercadona: así su primer producto se ve sin desplazarse.
const VISIBLE_OWN = 3
const THUMB_SIZE = 44
const NO_EXTRA: ReadonlyArray<SearchOption<string>> = []
const NOWHERE = 'No está en tus alimentos ni en Mercadona.'
const SEARCH_FAILED = 'No hemos podido buscar en Mercadona.'

type FoodSearchSelectProps = {
  label: string
  value: string
  placeholder: string
  hint?: string
  errorId?: string
  labelAddon?: ReactNode
  searchLabel?: string
  emptyText?: string
  // Ya filtrados por quien lo usa: esa es la restricción.
  foods: readonly Food[]
  // Grupos al abrir sin buscar.
  groupBy?: (food: Food) => string
  // P. ej. «Dejar para luego» o los platos de una opción propia.
  extraOptions?: ReadonlyArray<SearchOption<string>>
  // Un alimento propio o una opción extra.
  onChange: (value: string) => void
  mercadona?: boolean
  // Sin escribir no se enseña la lista de alimentos; con una letra ya busca.
  searchOnly?: boolean
  // Alimentos de la casa que aquí no se pueden elegir: sus productos tampoco se ofrecen como nuevos.
  alsoLinked?: readonly Food[]
  // Sin él no se ofrece crear alimentos ni productos nuevos desde aquí (solo elegir de los que hay).
  onCreate?: (prefill: FoodPrefill) => void
}

// Lo de Mercadona, debajo de lo propio: esqueleto, productos o aviso de que no se ha podido buscar.
function MercadonaResults({ search, products, onChoose }: { search: MercadonaSearch; products: MercadonaProduct[]; onChoose: (product: MercadonaProduct) => void }) {
  const found = search.status === 'searching' || products.length > 0
  return (
    <div className="flex flex-col gap-1">
      {found && <p className="mt-2 px-2 text-section">En Mercadona</p>}
      {search.status === 'searching' && <ProductSkeleton />}
      {products.length > 0 && <ProductRows products={products} onChoose={onChoose} label="En Mercadona" trailing="plus" limit={VISIBLE_PRODUCTS} />}
      <div aria-live="polite" className="empty:hidden">
        {search.status === 'error' && <p className="px-2 pt-2 text-body text-muted-foreground">{SEARCH_FAILED}</p>}
      </div>
    </div>
  )
}

// El buscador de alimentos de la app: lo propio primero, debajo lo de Mercadona y, siempre, crearlo a mano.
export function FoodSearchSelect({
  foods,
  groupBy,
  extraOptions = NO_EXTRA,
  onChange,
  mercadona = true,
  searchOnly = false,
  alsoLinked,
  onCreate,
  ...field
}: FoodSearchSelectProps) {
  const [query, setQuery] = useState('')
  const trimmed = query.trim()
  const searching = trimmed.length >= (searchOnly ? 1 : MIN_SEARCH_LENGTH)
  const canCreate = onCreate !== undefined
  const search = useMercadonaSearch(query, mercadona && canCreate)

  // Un producto ya vinculado no se repite: sale como el alimento propio, aunque se llame de otra forma.
  const linked = new Set([...foods, ...(alsoLinked ?? [])].flatMap((food) => foodProducts(food).map((product) => product.id)))
  const products = search.products.filter((product) => !linked.has(product.id))
  const found = new Set(search.products.map((product) => product.id))
  const isFound = (food: Food) => foodProducts(food).some((product) => found.has(product.id))

  const toOption = (food: Food, group?: string): SearchOption<string> => ({ value: food.id, label: food.name, group })
  const byName = searching ? foods.filter((food) => matchesQuery(food.name, trimmed)) : []
  const byProduct = searching ? foods.filter((food) => !matchesQuery(food.name, trimmed) && isFound(food)) : []
  const options: SearchOption<string>[] = searching
    ? [
        ...extraOptions,
        ...byName.map((food) => toOption(food, OWN_GROUP)),
        ...byProduct.map((food) => ({ ...toOption(food, OWN_GROUP), forced: true })),
      ]
    : [
        ...(canCreate ? [{ value: CREATE_FOOD, label: 'Crear alimento nuevo…', pinned: true, icon: 'plus' as const }] : []),
        ...extraOptions,
        ...(searchOnly ? [] : foods.map((food) => toOption(food, groupBy?.(food)))),
      ]

  const foodById = new Map(foods.map((food) => [food.id, food]))
  function renderMedia(value: string) {
    const food = foodById.get(value)
    if (food) {
      return <ProductThumb url={food.mercadonaProduct?.thumbnailUrl ?? null} size={THUMB_SIZE} icon={STORE_ICON[food.store]} />
    }
    const extra = extraOptions.find((option) => option.value === value)
    return extra && !extra.pinned ? <ProductThumb url={null} size={THUMB_SIZE} icon={UtensilsCrossed} /> : null
  }

  const manualName = sentenceCase(trimmed)
  const nowhere = search.status === 'done' && search.products.length === 0 ? NOWHERE : null
  // Mercadona solo trae productos ya vinculados a alimentos que aquí no salen: «Sin resultados», no una lista en blanco.
  const allLinked = search.status === 'done' && search.products.length > 0 && products.length === 0

  return (
    <SearchSelect
      {...field}
      options={options}
      onQueryChange={setQuery}
      selectedLabel={foodById.get(field.value)?.name ?? labelOfValue(extraOptions, field.value)}
      onChange={(next, typed) => (next === CREATE_FOOD ? onCreate?.({ name: sentenceCase(typed) }) : onChange(next))}
      renderMedia={renderMedia}
      // Con `searchOnly` no hay nada debajo de lo propio a lo que dejar sitio.
      searchLimit={searching && !searchOnly ? VISIBLE_OWN : undefined}
      noResults={searching && mercadona && canCreate && !allLinked ? nowhere : undefined}
      fixedHeight
      extra={
        searching && mercadona && canCreate
          ? (close) => (
              <MercadonaResults
                search={search}
                products={products}
                onChoose={(product) => {
                  onCreate?.({ name: product.name, product })
                  close()
                }}
              />
            )
          : undefined
      }
      footer={
        searching && canCreate
          ? (close) => (
              <div className="-mx-4 border-t border-border px-4 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    // Solo si ya se buscó en Mercadona: si no, la ficha aún tiene que hacerlo.
                    onCreate?.({ name: manualName, ...(mercadona && { manual: true }) })
                    close()
                  }}
                  className="flex min-h-12 w-full items-center gap-3 rounded-inner px-2 text-left text-body font-[650] text-primary outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
                >
                  <Plus className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
                  <span className="min-w-0 flex-1">Crear «{manualName}» a mano</span>
                </button>
              </div>
            )
          : undefined
      }
    />
  )
}

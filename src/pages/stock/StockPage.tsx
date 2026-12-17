import { ClipboardCheck, Plus, ReceiptText } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { FloatingNotice } from '@/components/FloatingNotice'
import { Loading } from '@/components/Loading'
import { PageHeader } from '@/components/PageHeader'
import { SearchBox } from '@/components/SearchBox'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card, CardDescription } from '@/components/ui/card'
import { LOCATION_LABEL, options, type StorageLocation } from '@/lib/catalogLabels'
import { todayISO } from '@/lib/dates'
import { setFoodPresence } from '@/lib/foodPresence'
import { matchFoods } from '@/lib/foodAppearances'
import type { StockItem } from '@/lib/stock'
import { groupByFood, groupPlaceText, groupQuantityText, presentFoods, stockQuantityText, stockSummary } from '@/lib/stockView'
import { isString, usePersistedState } from '@/lib/usePersistedState'
import { ROUTES, stockFoodPath } from '@/routes/paths'
import { PlanLoadError } from '../plan/PlanLoadError'
import { FoodStockRow } from './FoodStockRow'
import { PresenceRow } from './PresenceRow'
import { StockRow } from './StockRow'
import { useFinish } from './useFinish'
import { stockItemName, useStockData, type StockData } from './useStockData'

const LOCATION_PARAM = 'sitio'
const DEFAULT_LOCATION: StorageLocation = 'fridge'
const LOCATION_OPTIONS = options(LOCATION_LABEL)
// «No hay nada en la nevera»: el sitio dentro de la frase.
const EMPTY_TEXT: Record<StorageLocation, string> = {
  pantry: 'No hay nada en la despensa.',
  fridge: 'No hay nada en la nevera.',
  freezer: 'No hay nada en el congelador.',
}

const isLocation = (value: string | null): value is StorageLocation => value !== null && value in LOCATION_LABEL

function subtitleOf(data: StockData): string {
  const { products, opened } = stockSummary(data.items)
  if (products === 0) {
    return presentFoods(data.foods.values(), data.presence, 'all').length > 0 ? 'Sin envases en casa' : 'Nada en casa todavía'
  }
  const productsText = products === 1 ? '1 producto' : `${products} productos`
  if (opened === 0) return `${productsText} en casa`
  return `${productsText} en casa · ${opened === 1 ? '1 abierto' : `${opened} abiertos`}`
}

type PreparedSectionProps = {
  rows: StockItem[]
  data: StockData
  today: string
}

// Platos preparados: siguen por envase (cada tanda tiene su fecha).
function PreparedSection({ rows, data, today }: PreparedSectionProps) {
  if (rows.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="mt-3 text-section">Platos preparados</h2>
      <ul className="flex flex-col gap-2">
        {rows.map((item) => (
          <StockRow
            key={item.id}
            item={item}
            name={stockItemName(item, data)}
            quantity={stockQuantityText(item, undefined)}
            today={today}
          />
        ))}
      </ul>
    </section>
  )
}

// Lo que se enseña: por sitio (sin texto) o lo que coincide en toda la casa (con texto).
function visibleStock(data: StockData, location: StorageLocation, query: string) {
  const prepared = (items: StockItem[]) => items.filter((item) => item.dishId !== null)
  if (query === '') {
    return {
      groups: groupByFood(
        data.items.filter((item) => item.location === location),
        data.foods,
      ),
      present: presentFoods(data.foods.values(), data.presence, location),
      prepared: prepared(data.items.filter((item) => item.location === location)).sort(byItemName(data)),
    }
  }
  const named = prepared(data.items).map((item) => ({ item, name: stockItemName(item, data) }))
  return {
    groups: matchFoods(groupByFood(data.items, data.foods), query),
    present: matchFoods(presentFoods(data.foods.values(), data.presence, 'all'), query),
    prepared: matchFoods(named, query).map(({ item }) => item).sort(byItemName(data)),
  }
}

const COLLATOR = new Intl.Collator('es')
const byItemName = (data: StockData) => (a: StockItem, b: StockItem) =>
  COLLATOR.compare(stockItemName(a, data), stockItemName(b, data))

export function StockPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const [params, setParams] = useSearchParams()
  const { data, loadError, reload } = useStockData(householdId)
  const [search, setSearch] = usePersistedState('stock:search', '', { parse: (raw) => (isString(raw) ? raw : undefined) })
  const requested = params.get(LOCATION_PARAM)
  const location = isLocation(requested) ? requested : DEFAULT_LOCATION
  const today = todayISO()
  const query = search.trim()
  const searching = query !== ''
  const { busy, notice, finish, clear } = useFinish(reload)
  const noticeRef = useRef<HTMLDivElement>(null)
  // La fila acabada desaparece con su botón enfocado: el foco pasa al aviso en lugar de perderse.
  useEffect(() => {
    if (notice && document.activeElement === document.body) noticeRef.current?.focus({ preventScroll: true })
  }, [notice])

  const finishFood = (foodId: string, name: string) => {
    if (!householdId) return
    // «Hay / no hay» sí se puede deshacer: vuelve a «hay» con la semana de compra que tenía.
    const week = data?.presence.get(foodId)?.listWeek ?? null
    const undo = () =>
      void finish(foodId, `${name}: vuelve a «hay».`, () => setFoodPresence(householdId, foodId, true, week))
    void finish(foodId, `${name}: apuntado que no queda.`, () => setFoodPresence(householdId, foodId, false), undo)
  }

  const shown = data ? visibleStock(data, location, query) : null
  const isEmpty = shown !== null && shown.groups.length + shown.present.length + shown.prepared.length === 0

  return (
    <>
      <PageHeader
        title="Stock"
        subtitle={data ? subtitleOf(data) : undefined}
        action={
          <div className="flex gap-2">
            <Button asChild size="icon" variant="outline">
              <Link to={ROUTES.reviewStock} aria-label="Repasar el stock">
                <ClipboardCheck strokeWidth={1.9} aria-hidden />
              </Link>
            </Button>
            <Button asChild size="icon" variant="outline">
              <Link to={ROUTES.receipt} aria-label="Leer ticket de Mercadona">
                <ReceiptText strokeWidth={1.9} aria-hidden />
              </Link>
            </Button>
            <Button asChild size="icon" variant="outline">
              <Link to={ROUTES.newStock} aria-label="Añadir al stock">
                <Plus strokeWidth={1.9} aria-hidden />
              </Link>
            </Button>
          </div>
        }
      />
      <div className="flex flex-col gap-2">
        <SearchBox label="¿Tengo…?" value={search} onChange={setSearch} />
        {/* Con texto se busca en toda la casa: el sitio no pinta nada. */}
        {!searching && (
          <Segmented
            label="Ubicación"
            options={LOCATION_OPTIONS}
            value={location}
            onChange={(next) => {
              clear()
              setParams({ [LOCATION_PARAM]: next }, { replace: true, preventScrollReset: true })
            }}
          />
        )}
        {!data && !loadError && <Loading />}
        {loadError && <PlanLoadError message={loadError} onRetry={() => void reload()} />}
        {shown && isEmpty && (
          <Card>
            <CardDescription>{searching ? `No tienes «${query}».` : EMPTY_TEXT[location]}</CardDescription>
            <Button asChild variant="outline">
              <Link to={ROUTES.newStock}>{searching ? 'Añadir al stock' : 'Añadir'}</Link>
            </Button>
          </Card>
        )}
        {data && shown && (
          <>
            {shown.groups.length > 0 && (
              <ul className="flex flex-col gap-2">
                {shown.groups.map((group) => (
                  <FoodStockRow
                    key={group.foodId}
                    to={stockFoodPath(group.foodId, searching ? undefined : location)}
                    name={group.name}
                    places={groupPlaceText(group)}
                    quantity={groupQuantityText(group)}
                    thumbnailUrl={group.food?.mercadonaProduct?.thumbnailUrl ?? null}
                    byEye={group.food?.stockMode === 'by_pack'}
                  />
                ))}
              </ul>
            )}
            <PreparedSection rows={shown.prepared} data={data} today={today} />
            {shown.present.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="mt-3 text-section">A ojo (hay o no hay)</h2>
                <ul className="flex flex-col gap-2">
                  {shown.present.map((food) => (
                    <PresenceRow
                      key={food.id}
                      name={food.name}
                      thumbnailUrl={food.mercadonaProduct?.thumbnailUrl ?? null}
                      finishing={busy.has(food.id)}
                      onFinish={() => finishFood(food.id, food.name)}
                    />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
        <FloatingNotice
          ref={noticeRef}
          message={notice && !notice.failed ? notice.text : null}
          onUndo={notice?.onUndo}
          onDismiss={clear}
        >
          {notice?.failed && (
            <p role="alert" className="rounded-card bg-card p-3 text-body text-destructive shadow-flotante dark:ring-1 dark:ring-border">
              {notice.text}
            </p>
          )}
        </FloatingNotice>
      </div>
    </>
  )
}

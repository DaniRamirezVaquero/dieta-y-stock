import { Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { FloatingNotice } from '@/components/FloatingNotice'
import { cn } from '@/lib/utils'
import { useFirstLoad } from '@/components/useFirstLoad'
import { StockSkeleton } from '@/components/Skeleton'
import { RowMenu } from '@/components/RowMenu'
import { SearchBox } from '@/components/SearchBox'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card, CardDescription } from '@/components/ui/card'
import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import { todayISO } from '@/lib/dates'
import { setFoodPresence } from '@/lib/foodPresence'
import { presenceAge } from '@/lib/presenceAge'
import type { Food } from '@/lib/foods'
import { markHouseholdMissing } from '@/lib/householdItems'
import { matchFoods } from '@/lib/foodAppearances'
import type { StockItem } from '@/lib/stock'
import { breakdownText, elsewhereText, envelopesText, groupAt } from '@/lib/stockPlaces'
import { groupByFood, groupQuantity, presentFoods, stockQuantity } from '@/lib/stockView'
import { capitalizeFirst, pluralizeUnit } from '@/lib/text'
import { isString, usePersistedState } from '@/lib/usePersistedState'
import { ROUTES, stockFoodPath } from '@/routes/paths'
import { PlanLoadError } from '../plan/PlanLoadError'
import { FoodStockRow } from './FoodStockRow'
import { urgentBadge } from './urgentBadge'
import { HouseholdStock } from './HouseholdStock'
import { LOCATION_ICON } from './locationView'
import { PresenceRow } from './PresenceRow'
import { StockRow } from './StockRow'
import { useFinish } from './useFinish'
import { householdProducts, stockItemName, useStockData, type StockData } from './useStockData'

const LOCATION_PARAM = 'sitio'
const DEFAULT_LOCATION: StorageLocation = 'fridge'
// «No hay nada en la nevera»: el sitio dentro de la frase.
const EMPTY_TEXT: Record<StorageLocation, string> = {
  pantry: 'No hay nada en la despensa.',
  fridge: 'No hay nada en la nevera.',
  freezer: 'No hay nada en el congelador.',
}

const SECTION_PARAM = 'apartado'
const HOUSE_PARAM_VALUE = 'casa'
type Tab = StorageLocation | 'house'
// En el orden en que se miran.
const TAB_ORDER: StorageLocation[] = ['fridge', 'pantry', 'freezer']

const isLocation = (value: string | null): value is StorageLocation => value !== null && value in LOCATION_LABEL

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
            quantity={stockQuantity(item, undefined)}
            today={today}
          />
        ))}
      </ul>
    </section>
  )
}

// Los alimentos del catálogo: los productos de casa tienen su apartado.
const food = (data: StockData) => [...data.foods.values()].filter((item) => !item.household)

// Lo que se enseña: por sitio (sin texto) o lo que coincide en toda la casa (con texto).
function visibleStock(data: StockData, location: StorageLocation, query: string) {
  const prepared = (items: StockItem[]) => items.filter((item) => item.dishId !== null)
  if (query === '') {
    return {
      // El grupo entero: la fila enseña lo de este sitio y dice lo que hay en otros.
      groups: groupByFood(data.items, data.foods).filter((group) => group.locations.includes(location)),
      present: presentFoods(food(data), data.presence, location),
      prepared: prepared(data.items.filter((item) => item.location === location)).sort(byItemName(data)),
    }
  }
  const named = prepared(data.items).map((item) => ({ item, name: stockItemName(item, data) }))
  return {
    groups: matchFoods(groupByFood(data.items, data.foods), query),
    present: matchFoods(presentFoods(food(data), data.presence, 'all'), query),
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
  const { data, loadError, reload } = useStockData(householdId, { live: true })
  const firstLoad = useFirstLoad('stock', data !== null && data !== undefined)
  const [search, setSearch] = usePersistedState('stock:search', '', { parse: (raw) => (isString(raw) ? raw : undefined) })
  const requested = params.get(LOCATION_PARAM)
  const location = isLocation(requested) ? requested : DEFAULT_LOCATION
  const inHouse = params.get(SECTION_PARAM) === HOUSE_PARAM_VALUE
  const today = todayISO()
  const query = search.trim()
  const searching = query !== ''
  const [focused, setFocused] = useState(false)
  const { busy, notice, finish, clear } = useFinish(reload)
  const noticeRef = useRef<HTMLDivElement>(null)
  // La fila acabada desaparece con su botón enfocado: el foco pasa al aviso en lugar de perderse.
  useEffect(() => {
    if (notice && document.activeElement === document.body) noticeRef.current?.focus({ preventScroll: true })
  }, [notice])

  const finishFood = (foodId: string, name: string) => {
    if (!householdId) return
    // «Hay / no hay» sí se puede deshacer: vuelve a «hay» con la semana de compra que tenía.
    const before = data?.presence.get(foodId)
    const undo = () =>
      void finish(foodId, `${name}: vuelve a «hay».`, () =>
        setFoodPresence(householdId, foodId, true, before?.listWeek ?? null, before?.changedAt ?? null),
      )
    void finish(foodId, `${name}: apuntado que no queda.`, () => setFoodPresence(householdId, foodId, false), undo)
  }

  // «Sigue habiendo» y «He comprado más» (#280): renuevan la fecha sin apagar el «hay».
  const renewFood = (foodId: string, name: string, done: string) => {
    if (!householdId) return
    const before = data?.presence.get(foodId)
    const undo = () =>
      void finish(foodId, `${name}: como estaba.`, () =>
        setFoodPresence(householdId, foodId, true, before?.listWeek ?? null, before?.changedAt ?? null),
      )
    // Sin semana: renovar no es comprar desde la lista y no borra lo añadido a mano.
    void finish(foodId, `${name}: ${done}.`, () => setFoodPresence(householdId, foodId, true), undo)
  }

  const setHave = (item: Food, have: boolean) => {
    if (!householdId) return
    const week = data?.presence.get(item.id)?.listWeek ?? null
    if (have) {
      const undo = () => void finish(item.id, `${item.name}: vuelve a «no hay».`, () => markHouseholdMissing(householdId, item.id))
      return void finish(item.id, `${item.name}: hay.`, () => setFoodPresence(householdId, item.id, true), undo)
    }
    const undo = () => void finish(item.id, `${item.name}: vuelve a «hay».`, () => setFoodPresence(householdId, item.id, true, week))
    void finish(item.id, `${item.name}: apuntado en la lista de la compra.`, () => markHouseholdMissing(householdId, item.id), undo)
  }

  const shown = data && !inHouse ? visibleStock(data, location, query) : null
  const isEmpty = shown !== null && shown.groups.length + shown.present.length + shown.prepared.length === 0
  const hasHouse = data ? [...data.foods.values()].some((item) => item.household) : false
  const tabs: { value: Tab; label: string }[] = [
    ...TAB_ORDER.map((value) => ({ value, label: LOCATION_LABEL[value] })),
    ...(hasHouse ? [{ value: 'house' as const, label: 'Hogar' }] : []),
  ]
  const changeTab = (next: Tab) => {
    clear()
    setParams(next === 'house' ? { [SECTION_PARAM]: HOUSE_PARAM_VALUE } : { [LOCATION_PARAM]: next }, {
      replace: true,
      preventScrollReset: true,
    })
  }
  const count = shown ? shown.groups.length + shown.present.length : data ? householdProducts(data, query).length : 0
  const countText = [
    pluralizeUnit(count, 'alimento'),
    ...(shown && shown.prepared.length > 0 ? [pluralizeUnit(shown.prepared.length, 'plato')] : []),
  ].join(' · ')

  return (
    <>
      <div className={cn('flex flex-col gap-2', firstLoad && 'stagger-in')}>
        <header className="flex min-h-11 items-center gap-2">
          <h1 className="min-w-0 flex-1 text-display">Stock</h1>
          <RowMenu
            name="Stock"
            label="Más acciones de Stock"
            triggerVariant="outline"
            items={[
              { label: 'Repasar', srName: 'el stock', hint: 'Cuadrar lo que hay en casa', to: ROUTES.reviewStock },
              { label: 'Ticket', srName: 'de Mercadona', hint: 'Meter la compra desde el ticket', to: ROUTES.receipt },
            ]}
          />
          <Button asChild size="icon" variant="outline">
            <Link to={ROUTES.newStock} aria-label="Añadir al stock">
              <Plus strokeWidth={1.9} aria-hidden />
            </Link>
          </Button>
        </header>
        {/* El buscador, solo en su línea. «Cancelar» sale al usarlo; el input no se vuelve a montar. */}
        <div
          className="flex min-w-0 items-center gap-2"
          onFocus={() => setFocused(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
          }}
        >
          <div className="min-w-0 flex-1">
            <SearchBox label="¿Tengo…?" value={search} onChange={setSearch} />
          </div>
          {(focused || search !== '') && (
            <Button
              type="button"
              variant="ghost"
              className="shrink-0 px-2"
              // Sin esto, el campo pierde el foco y el botón desaparece antes del clic.
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => {
                setSearch('')
                setFocused(false)
                if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
              }}
            >
              Cancelar
            </Button>
          )}
        </div>
        {/* La misma altura buscando y sin buscar: nada salta. */}
        {searching ? (
          <p className="flex min-h-[52px] items-center justify-between gap-2 px-1 text-label text-muted-foreground">
            <span>{inHouse ? 'En Hogar' : 'En todos los sitios'}</span>
            {data && <span className="tabular-nums">{countText}</span>}
          </p>
        ) : (
          <Segmented label="Ubicación" options={tabs} value={inHouse ? 'house' : location} onChange={changeTab} fit />
        )}
        {!data && !loadError && <StockSkeleton />}
        {loadError && <PlanLoadError message={loadError} onRetry={() => void reload()} />}
        {shown && isEmpty && (
          <Card>
            <CardDescription>{searching ? `No tienes «${query}».` : EMPTY_TEXT[location]}</CardDescription>
            <Button asChild variant="outline">
              <Link to={ROUTES.newStock}>{searching ? 'Añadir al stock' : 'Añadir'}</Link>
            </Button>
          </Card>
        )}
        {data && inHouse && <HouseholdStock data={data} query={query} busy={busy} onHave={setHave} />}
        {data && shown && (
          <>
            {shown.groups.length > 0 && (
              <ul className="flex flex-col gap-2">
                {shown.groups.map((group) => {
                  const here = searching ? group : groupAt(group, location)
                  const other = searching ? null : elsewhereText(group, location)
                  return (
                    <FoodStockRow
                      key={group.foodId}
                      to={stockFoodPath(group.foodId, searching ? undefined : location)}
                      name={group.name}
                      envelopes={searching ? breakdownText(group) : capitalizeFirst(envelopesText(here))}
                      quantity={groupQuantity(here)}
                      thumbnailUrl={group.food?.mercadonaProduct?.thumbnailUrl ?? null}
                      elsewhere={other && { text: other.text, icon: LOCATION_ICON[other.first] }}
                      urgent={urgentBadge(here, today)}
                    />
                  )
                })}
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
                      age={data && presenceAge(food, data.presence.get(food.id), today)}
                      onRenew={(done) => renewFood(food.id, food.name, done)}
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

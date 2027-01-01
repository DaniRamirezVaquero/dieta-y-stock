import { coveredUsesText, mealDayText } from '@/lib/needUses'
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  House,
  Plus,
  Ban,
  ShoppingBasket,
  ShoppingCart,
  TriangleAlert,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { backFrom } from '@/components/useBackTarget'
import { TEXT_LINK } from '@/pages/today/textLink'
import { useAuth } from '@/auth/useAuth'
import { FloatingNotice } from '@/components/FloatingNotice'
import { FoldSection } from '@/components/FoldSection'
import { useFirstLoad } from '@/components/useFirstLoad'
import { ShoppingSkeleton } from '@/components/Skeleton'
import { PageHeader } from '@/components/PageHeader'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { STORE_LABEL, type StorageLocation, type StoreKind } from '@/lib/catalogLabels'
import { addDays, formatDateRange, formatWeekRange, isValidISODate, isoWeekday, mondayOf, todayISO } from '@/lib/dates'
import { setFoodPresence, type FoodPresence } from '@/lib/foodPresence'
import { STORE_ICON } from '@/lib/storeIcons'
import { deleteFood, fetchFood, fetchFoods, foodToDraft, quickFoodDraft, saveFood, setFoodStore, validateFoodDraft, type Food } from '@/lib/foods'
import { packChange } from '@/lib/productDraft'
import { fetchShoppingMargin } from '@/lib/household'
import { fetchMercadonaAisles, type MercadonaAisle } from '@/lib/mercadona'
import { purchaseAmountText } from '@/lib/purchaseRounding'
import { rowKey, SHOPPING_MARGIN_DEFAULT, splitBought, splitFreshWeeks, STORE_ORDER, type ShoppingRow as Row } from '@/lib/shoppingList'
import { saveFoodSwap } from '@/lib/foodSwaps'
import { shoppingListFor, shoppingNeedsFor } from '@/lib/shoppingAssemble'
import { addShoppingExtra, removeShoppingExtras } from '@/lib/shoppingExtrasData'
import { addShoppingSkip, removeShoppingSkip } from '@/lib/shoppingSkips'
import type { ListScope } from '@/lib/shoppingRange'
import { pendingStoreLines, purchaseLocation, storeLines } from '@/lib/shoppingStore'
import { loadShoppingStatic, loadShoppingStock, type ShoppingStatic, type ShoppingStock } from '@/lib/shoppingWeek'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { useBackgroundRefresh } from '@/lib/useDataVersion'
import { replaceDietFood } from '@/lib/replaceFood'
import { addStock, undoPurchase } from '@/lib/stock'
import { MARGIN_HASH, ROUTES, profilePath, storeShoppingPath } from '@/routes/paths'
import { ENTER_MS, LEAVE_MS, SETTLE_MS } from '@/lib/shoppingSettle'
import { asBoolean, isString, listOf, oneOf, usePersistedState } from '@/lib/usePersistedState'
import { cn } from '@/lib/utils'
import { setHouseholdQuantity } from '@/lib/householdItems'
import { readLastStore, rememberStore } from '@/lib/lastStore'
import { QuickFoodForm } from '@/pages/catalog/QuickFoodForm'
import { PlanLoadError } from '../plan/PlanLoadError'
import { AddSheet, type AddStart } from './add/AddSheet'
import { EMPTY_AMOUNT, newFoodGrams, type NewFoodAmount } from './newFoodAmount'
import { NewFoodAmountField } from './NewFoodAmountField'
import { FoldAway } from './FoldAway'
import { ShoppingRow, type RowError, type RowPanel } from './ShoppingRow'
import { useDeferredRemoval } from './useDeferredRemoval'
import { useShoppingNewFood, type OnCreateFood } from './useShoppingNewFood'

const ALL_STORES = Object.keys(STORE_LABEL) as StoreKind[]

// «Otra» en el catálogo es «Otra / online» en la lista de la compra.
const STORE_HEADING = { ...STORE_LABEL, other: 'Otra / online' }

function StoreIcon({ store }: { store: StoreKind }) {
  const Icon = STORE_ICON[store]
  return <Icon className="size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
}

// Aviso con el que el servidor rechaza una compra tocada: en la fila va como enlace a Stock.
const STOCK_HINT = ' ajústala desde Stock.'
const TOUCHED_MESSAGE = `Esa compra ya se ha tocado en el stock:${STOCK_HINT}`

function toRowError(message: string): RowError {
  return message.endsWith(STOCK_HINT)
    ? { message: message.slice(0, -STOCK_HINT.length), stockLink: true }
    : { message, stockLink: false }
}


// El stock va con la semana y el alcance que se pidieron: una respuesta de otra lista no se aplica.
type WeekStock = ShoppingStock & { monday: string; scope: ListScope }
// Lo último que enseñó la lista de esa semana y ese alcance.
type ShoppingMemory = { statics: ShoppingStatic; stock: WeekStock }
type RowOutcome = { error: string | null; refreshed: boolean }

// ?semana=YYYY-MM-DD solo vale si es un lunes; si no, la semana de hoy.
function mondayFromParam(param: string | null): string {
  return param && isValidISODate(param) && isoWeekday(param) === 1 ? param : mondayOf(todayISO())
}

// ?alcance=semana limita la lista a esta semana; =dieta, hasta el final de la dieta; sin él (o con otro valor), el
// último alcance elegido aquí.
const scopeFromParam = (param: string | null, remembered: ListScope): ListScope =>
  param === 'semana' ? 'week' : param === 'dieta' ? 'diet' : remembered
const parseScope = oneOf<ListScope>(['week', 'diet'])
const isStore = (raw: unknown): raw is StoreKind => STORE_ORDER.includes(raw as StoreKind)
// De entrada, Mercadona abierta y las demás tiendas plegadas; luego manda lo que haga la persona.
const FOLDED_STORES_AT_FIRST = STORE_ORDER.filter((store) => store !== 'mercadona')
const SCOPE_OPTIONS = [
  { value: 'week', label: 'Esta semana' },
  { value: 'diet', label: 'Toda la dieta' },
] as const

// Un producto de la casa quitado que aún se puede recuperar.
type Removal = { foodId: string; key: string; name: string }

// Las filas se separan con una línea que cada una lleva dentro, para que no llegue a los bordes de la tarjeta.
const ROW_LIST = 'flex flex-col [&>li+li_[data-row-line]]:border-t'

export function ShoppingPage() {
  const [loaded, setLoaded] = useState(false)
  const firstLoad = useFirstLoad('shopping', loaded)
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [params, setParams] = useSearchParams()
  const monday = mondayFromParam(params.get('semana'))
  const [rememberedScope, setRememberedScope] = usePersistedState<ListScope>('shopping:scope', 'diet', { parse: parseScope })
  const scope = scopeFromParam(params.get('alcance'), rememberedScope)
  const thisMonday = mondayOf(todayISO())

  const memoryKey = `shopping|${householdId}|${monday}|${scope}|${todayISO()}`
  const [statics, setStatics] = useState<ShoppingStatic | null>(() => recall<ShoppingMemory>(memoryKey)?.statics ?? null)
  const [stockState, setStockState] = useState<WeekStock | null>(() => recall<ShoppingMemory>(memoryKey)?.stock ?? null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyRows, setBusyRows] = useState<string[]>([])
  const [rowErrors, setRowErrors] = useState<Record<string, RowError>>({})
  // Lo que se ve al instante al marcar o desmarcar, hasta que llega el stock real.
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({})
  const [reloads, setReloads] = useState(0)
  // Margen de compra de la casa: null hasta leerlo (la lista no se pinta antes para que no cambie al llegar).
  const [marginPct, setMarginPct] = useState<number | null>(() => recall(`margin|${householdId}`))
  // Aviso flotante de lo que no se ve en la propia lista (marcar y desmarcar sí se ve: no avisa); «Dónde guardar»
  // vuelve aquí con el aviso de que la compra ya está guardada.
  const arrivedStored = (useLocation().state as { stored?: boolean } | null)?.stored === true
  const [notice, setNotice] = useState<string | null>(arrivedStored ? 'Compra guardada.' : null)
  // Lo último que se ha saltado con «Esta vez no», que aún se puede deshacer desde el aviso.
  const [justSkipped, setJustSkipped] = useState<{ foodId: string; listWeek: string; name: string } | null>(null)
  // Marcar y desmarcar mueve la fila de grupo: se dice solo a quien usa lector de pantalla.
  const [announcement, setAnnouncement] = useState('')
  const [renewed, setRenewed] = useState<{ name: string; undo: () => void } | null>(null)
  // Lo que había antes de marcar cada fila «hay / no hay», para que desmarcarla lo devuelva con su fecha (#280).
  const presenceBefore = useRef(new Map<string, FoodPresence>())
  // Filas que se quedan en su sitio hasta que acaba de guardarse (las que se compran desde el editor).
  const [heldRows, setHeldRows] = useState<string[]>([])
  // Filas recién marcadas que aún no bajan a «Comprado»: se ven marcadas en su sitio hasta que pasa `SETTLE_MS`.
  const [settling, setSettling] = useState<string[]>([])
  const settleTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  // Filas que se pliegan al irse de su tienda y filas que acaban de llegar a su nuevo grupo (solo para animarlas).
  const [leaving, setLeaving] = useState<string[]>([])
  const [entering, setEntering] = useState<string[]>([])
  // Lo plegado y desplegado se conserva al salir de la pantalla y volver.
  const [boughtOpen, setBoughtOpen] = usePersistedState('shopping:boughtOpen', false, { parse: asBoolean })
  // Tiendas plegadas (se recuerda aunque la tienda desaparezca y vuelva).
  const [foldedStores, setFoldedStores] = usePersistedState('shopping:foldedStores', FOLDED_STORES_AT_FIRST, {
    parse: listOf(isStore),
  })
  // Semanas de compra plegadas (lunes).
  const [foldedWeeks, setFoldedWeeks] = usePersistedState<string[]>('shopping:foldedWeeks', [], { parse: listOf(isString) })
  const [skippedOpen, setSkippedOpen] = usePersistedState('shopping:skippedOpen', false, { parse: asBoolean })
  const [coveredOpen, setCoveredOpen] = usePersistedState('shopping:coveredOpen', false, { parse: asBoolean })
  // Panel para apuntar cosas de la casa que no vienen de la dieta.
  // La hoja del «+»: cada apertura lleva una clave nueva para que arranque limpia.
  const [addSheet, setAddSheet] = useState<{ key: number; start: AddStart; closed?: boolean } | null>(null)
  const openAdd = (start: AddStart = { kind: 'search' }) => setAddSheet((now) => ({ key: (now?.key ?? 0) + 1, start }))
  // El panel abierto debajo de una fila: uno solo en toda la lista; abrir otro reemplaza al anterior.
  const [openPanel, setOpenPanel] = useState<{ key: string; panel: RowPanel } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // Casilla a la que llevar el foco cuando la fila enfocada se mueva de grupo y lo pierda.
  const focusAfterMove = useRef<string | null>(null)
  // Con una fila que baja tras la espera: el foco no se mueve hasta que esa fila ya no está entre las pendientes.
  const focusFromRow = useRef<string | null>(null)
  // Cada carga del stock lleva un número: solo vale la última.
  const stockLoadRef = useRef(0)
  const busyRef = useRef(new Set<string>())
  // Pasillos de Mercadona: si fallan, Mercadona va en una sola sección (no es motivo para no enseñar la lista).
  const [aisles, setAisles] = useState<ReadonlyMap<number, MercadonaAisle> | null>(() => recall('aisles'))

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const { isCurrent } = watchWrites()
    void fetchMercadonaAisles().then(({ data }) => {
      if (ignore || !data) return
      remember('aisles', data, isCurrent)
      setAisles(data)
    })
    return () => {
      ignore = true
    }
  }, [householdId])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const load = ++stockLoadRef.current
    const { isCurrent } = watchWrites()
    // Las semanas de compra salen del alcance, así que el stock se pide cuando ya se conocen.
    void (async () => {
      const loadedStatic = await loadShoppingStatic(householdId, monday, todayISO(), scope)
      if (ignore) return
      if (!loadedStatic.data) {
        setLoadError(loadedStatic.error?.message ?? null)
        return
      }
      const loadedStock = await loadShoppingStock(householdId, loadedStatic.data.range.mondays)
      if (ignore) return
      setStatics(loadedStatic.data)
      setLoadError(loadedStock.error?.message ?? null)
      // Se ha marcado algo mientras se cargaba: su propia recarga trae el stock bueno.
      if (loadedStock.data && load === stockLoadRef.current && busyRef.current.size === 0) {
        const stock = { ...loadedStock.data, monday, scope }
        remember(memoryKey, { statics: loadedStatic.data, stock }, isCurrent)
        setStockState(stock)
        setOptimistic({})
      }
    })()
    return () => {
      ignore = true
    }
  }, [householdId, monday, scope, reloads, memoryKey])

  useBackgroundRefresh((isCurrent) => {
    if (!householdId) return
    void (async () => {
      const loadedStatic = await loadShoppingStatic(householdId, monday, todayISO(), scope)
      if (!loadedStatic.data || !isCurrent()) return
      const loadedStock = await loadShoppingStock(householdId, loadedStatic.data.range.mondays)
      if (!loadedStock.data || !isCurrent()) return
      const next = loadedStatic.data
      const stock = { ...loadedStock.data, monday, scope }
      remember(memoryKey, { statics: next, stock }, isCurrent)
      const sameList = (now: { monday: string; scope: ListScope } | null) => now?.monday === monday && now.scope === scope
      setStatics((now) => (sameList(now) ? next : now))
      setStockState((now) => (sameList(now) ? stock : now))
    })()
  })

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const { isCurrent } = watchWrites()
    void fetchShoppingMargin(householdId).then((result) => {
      if (ignore) return
      if (result.data !== null) remember(`margin|${householdId}`, result.data, isCurrent)
      setMarginPct((current) => result.data ?? current ?? SHOPPING_MARGIN_DEFAULT)
    })
    return () => {
      ignore = true
    }
  }, [householdId, reloads])

  useEffect(() => {
    const timers = settleTimers.current
    return () => {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
    }
  }, [])

  // Sin dependencias a propósito: corre tras cada render, cuando la fila ya está en su nuevo grupo. Solo
  // mueve el foco si se ha perdido (cae en <body>): si la persona ya está en otra fila, no se le quita.
  useEffect(() => {
    const key = focusAfterMove.current
    if (!key) return
    const from = focusFromRow.current
    if (from && listRef.current?.querySelector(`[data-pending-food="${CSS.escape(from)}"]`)) return
    focusAfterMove.current = null
    focusFromRow.current = null
    const active = document.activeElement
    if (active && active !== document.body) return
    listRef.current?.querySelector<HTMLElement>(`[data-pending-food="${CSS.escape(key)}"] input`)?.focus({ preventScroll: true })
  })

  const ready =
    statics?.monday === monday && statics.scope === scope && stockState?.monday === monday && stockState.scope === scope
  async function deleteRemoved({ foodId, key }: Removal) {
    const { error } = await deleteFood(foodId)
    if (error) return setRowErrors((now) => ({ ...now, [key]: { message: error.message, stockLink: false } }))
    setStatics((now) => now && { ...now, data: { ...now.data, foods: now.data.foods.filter((food) => food.id !== foodId) } })
  }
  const removal = useDeferredRemoval(deleteRemoved)
  // Alimento creado desde «Añadir a la lista» o «Cambiar por»: entra en los de la lista sin recargarla.
  const newFood = useShoppingNewFood(householdId ?? '', (food) =>
    setStatics((now) => {
      if (!now || now.data.foods.some((candidate) => candidate.id === food.id)) return now
      const foods = [...now.data.foods, food].sort((a, b) => a.name.localeCompare(b.name, 'es'))
      return { ...now, data: { ...now.data, foods } }
    }),
  )
  // El alta desde el «+» (#147) pide la cantidad en la misma ficha; desde las filas, no.
  const [newAmount, setNewAmount] = useState<NewFoodAmount | null>(null)
  const [amountError, setAmountError] = useState<string | null>(null)
  const toAdd = useRef<{ grams: number | null; label: string } | null>(null)
  // Cada recarga de los productos de casa lleva un número: con dos toques seguidos solo vale la última.
  const householdLoadRef = useRef(0)
  const removalNoticeRef = useRef<HTMLDivElement>(null)
  const { commit: commitRemoval, hidden: removedFoods } = removal
  // Otro aviso ocupa el sitio del de quitar: lo quitado queda quitado.
  useEffect(() => {
    if (notice) void commitRemoval()
  }, [notice, commitRemoval])

  const foods = useMemo(
    () => new Map((statics?.data.foods ?? []).filter((food) => !removedFoods.includes(food.id)).map((food) => [food.id, food])),
    [statics, removedFoods],
  )
  // Los alimentos entre los que elegir al cambiar uno en la dieta (los productos de la casa no son de la dieta).
  const swapChoices = useMemo(() => [...foods.values()].filter((food) => !food.household), [foods])
  const needs = useMemo(() => {
    if (!ready || !statics || !stockState) return null
    return shoppingNeedsFor(statics, stockState, todayISO())
  }, [ready, statics, stockState])
  const list = useMemo(() => {
    if (!needs || !statics || !stockState || marginPct === null) return null
    return shoppingListFor({
      needs,
      statics,
      stock: stockState,
      foods,
      aisles: aisles ?? undefined,
      today: todayISO(),
      marginPct,
    })
  }, [needs, statics, stockState, foods, aisles, marginPct])
  const shownMargin = marginPct ?? SHOPPING_MARGIN_DEFAULT
  const dishNames = useMemo(
    () => new Map((statics?.views ?? []).flatMap(({ view }) => [...view.catalog.dishes.values()].map((dish): [string, string] => [dish.id, dish.name]))),
    [statics],
  )
  // Lo comprado hoy que aún se puede colocar en su sitio.
  const storeAll = useMemo(
    () => (needs && stockState ? storeLines({ purchases: stockState.purchases, stock: stockState.stock, foods, needs, today: todayISO() }) : []),
    [needs, stockState, foods],
  )
  // Lo que queda por recolocar (el contador del botón).
  const toStore = useMemo(() => pendingStoreLines(storeAll), [storeAll])

  const reload = useCallback(() => {
    setLoadError(null)
    setReloads((count) => count + 1)
  }, [])
  const goToWeek = (target: string) => {
    setParams((now) => {
      const next = new URLSearchParams(now)
      next.set('semana', target)
      return next
    })
    setLoadError(null)
    setRowErrors({})
    setOptimistic({})
    setNotice(null)
    setJustSkipped(null)
  }

  if (!householdId) return null

  const pastWeek = ready && statics?.range.dates.length === 0
  const canSpan = statics?.monday === monday && statics.range.canSpan && !pastWeek
  const header = (
    <>
      <PageHeader
        title="Compra"
        subtitle={
          <span className="block tabular-nums">
            {ready && statics ? formatDateRange(monday, statics.range.end) : formatWeekRange(monday)}
          </span>
        }
        action={
          <div className="flex gap-2">
            {ready && !pastWeek && (
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Añadir a la lista"
                aria-haspopup="dialog"
                onClick={() => openAdd()}
              >
                <Plus strokeWidth={1.9} aria-hidden />
              </Button>
            )}
            <Button type="button" size="icon" variant="outline" aria-label="Semana anterior" onClick={() => goToWeek(addDays(monday, -7))}>
              <ChevronLeft strokeWidth={1.9} aria-hidden />
            </Button>
            <Button type="button" size="icon" variant="outline" aria-label="Semana siguiente" onClick={() => goToWeek(addDays(monday, 7))}>
              <ChevronRight strokeWidth={1.9} aria-hidden />
            </Button>
          </div>
        }
      />
      {canSpan && (
        <div className="mb-4">
          <Segmented
            label="Alcance de la lista"
            options={SCOPE_OPTIONS}
            value={scope}
            onChange={(value) => {
              setRememberedScope(value)
              setParams((now) => {
                const next = new URLSearchParams(now)
                next.set('alcance', value === 'week' ? 'semana' : 'dieta')
                return next
              }, { preventScrollReset: true })
            }}
          />
        </div>
      )}
      {monday !== thisMonday && !pastWeek && (
        <Button type="button" variant="ghost" className="-ml-3 -mt-2 mb-2 self-start" onClick={() => goToWeek(thisMonday)}>
          Esta semana
        </Button>
      )}
    </>
  )

  if (!ready || !statics || !stockState || !list) {
    return (
      <>
        {header}
        {loadError ? <PlanLoadError message={loadError} onRetry={reload} /> : <ShoppingSkeleton />}
      </>
    )
  }

  const setBusy = (key: string, busy: boolean) =>
    setBusyRows((now) => (busy ? [...now, key] : now.filter((id) => id !== key)))
  const setRowError = (key: string, error: RowError | null) =>
    setRowErrors((now) => {
      const { [key]: _gone, ...rest } = now
      return error === null ? rest : { ...rest, [key]: error }
    })
  const setOptimisticFor = (key: string, checked: boolean | null) =>
    setOptimistic((now) => {
      const { [key]: _gone, ...rest } = now
      return checked === null ? rest : { ...rest, [key]: checked }
    })

  // Solo recarga el stock y las compras: las dietas no cambian al marcar. Una respuesta que ya no es la
  // última se descarta; un fallo sale como aviso general. Devuelve false si falló.
  const createFromRow: OnCreateFood = (prefill, done) => {
    setNewAmount(null)
    newFood.create(prefill, done)
  }

  // El alimento recién creado desde el «+» entra en la lista. Si eso falla, ya existe: la hoja lo deja elegido.
  async function addCreated(food: Food) {
    const pending = toAdd.current
    toAdd.current = null
    if (!householdId || !statics || !pending) return openAdd({ kind: 'food', foodId: food.id })
    const { error } = await addShoppingExtra(householdId, food.id, statics.range.mondays[0], pending.grams)
    if (error) return openAdd({ kind: 'food', foodId: food.id, error: error.message })
    void refreshStock()
    openAdd({ kind: 'search', notice: `«${food.name} · ${pending.label}» está en la lista.` })
  }

  // `onApply` corre a la vez que el stock nuevo se pinta: para animar lo que aparece con él.
  async function refreshStock(onApply?: () => void): Promise<boolean> {
    if (!householdId || !statics) return true
    const load = ++stockLoadRef.current
    const { data, error } = await loadShoppingStock(householdId, statics.range.mondays)
    if (load !== stockLoadRef.current) return true
    if (data) {
      onApply?.()
      setStockState({ ...data, monday, scope })
      return true
    }
    setLoadError(error?.message ?? null)
    return false
  }

  // Tras apuntar o quitar un producto de la casa: sus alimentos y su «hay / no hay» (el resto de la lista no cambia).
  async function refreshHousehold(): Promise<void> {
    if (!householdId || !statics) return
    const load = ++householdLoadRef.current
    const [loadedFoods] = await Promise.all([fetchFoods(householdId, { withHousehold: true }), refreshStock()])
    if (load !== householdLoadRef.current) return
    if (!loadedFoods.data) {
      setLoadError(loadedFoods.error?.message ?? null)
      return
    }
    const foodsNow = loadedFoods.data
    setStatics((now) =>
      now && now.monday === statics.monday && now.scope === statics.scope ? { ...now, data: { ...now.data, foods: foodsNow } } : now,
    )
  }

  // Una acción por fila a la vez (la comprobación va antes de cualquier await). La casilla cambia al
  // instante y vuelve atrás si falla; si la acción se hizo pero la recarga falló, se queda como está.
  async function withRow(key: string, target: boolean, action: () => Promise<RowOutcome>): Promise<boolean> {
    if (busyRef.current.has(key)) return false
    busyRef.current.add(key)
    setRowError(key, null)
    setBusy(key, true)
    setOptimisticFor(key, target)
    let outcome: RowOutcome = { error: null, refreshed: true }
    try {
      outcome = await action()
      if (outcome.error) setRowError(key, toRowError(outcome.error))
      return outcome.error === null
    } finally {
      busyRef.current.delete(key)
      setBusy(key, false)
      if (outcome.error !== null || outcome.refreshed) setOptimisticFor(key, null)
    }
  }

  // «He comprado más» de algo que ya se daba por cubierto: renueva la fecha sin apagar el «hay».
  async function renewPresence(foodId: string, name: string) {
    if (!householdId) return
    const before = stockState?.presence.get(foodId)
    // Sin semana: renovar no es comprar desde la lista y no borra lo añadido a mano.
    const apply = async (week: string | null, since: string | null) => {
      const { error } = await setFoodPresence(householdId, foodId, true, week, since)
      if (error) setNotice(error.message)
      else await refreshStock()
      return !error
    }
    if (await apply(null, null)) setRenewed({ name, undo: () => void apply(before?.listWeek ?? null, before?.changedAt ?? null) })
  }

  // Una fila «hay / no hay» no mete envases: marcarla apunta que hay (de esta lista) y desmarcarla, que no.
  async function markPresence(row: Row, present: boolean): Promise<boolean> {
    return withRow(rowKey(row), present, async () => {
      if (!householdId) return { error: null, refreshed: true }
      const current = stockState?.presence.get(row.foodId)
      const key = rowKey(row)
      const before = present ? undefined : presenceBefore.current.get(key)
      // Solo vale lo de la última marca: una anterior no puede devolver un «hay» que ya no existe.
      presenceBefore.current.delete(key)
      if (present && current?.inStock) presenceBefore.current.set(key, current)
      const { error } = before
        ? await setFoodPresence(householdId, row.foodId, true, before.listWeek, before.changedAt ?? null)
        : await setFoodPresence(householdId, row.foodId, present, present ? row.listWeek : null)
      if (error) return { error: error.message, refreshed: true }
      return { error: null, refreshed: await refreshStock() }
    })
  }

  async function buy(row: Row, grams: number, location: StorageLocation): Promise<boolean> {
    if (row.presence) return markPresence(row, true)
    return withRow(rowKey(row), true, async () => {
      if (!householdId) return { error: null, refreshed: true }
      const { error } = await addStock(householdId, {
        kind: 'purchase',
        foodId: row.foodId,
        quantity: grams,
        location,
        listWeek: row.listWeek,
      })
      if (error) return { error: error.message, refreshed: true }
      return { error: null, refreshed: await refreshStock() }
    })
  }

  // Desmarcar deshace cada compra de esta fila (mismo alimento y sus semanas de compra). Si alguna ya no está
  // intacta no se deshace ninguna; si no, se intentan todas y se cuenta cuántas se han deshecho.
  async function unbuy(row: Row): Promise<boolean> {
    if (row.presence) return markPresence(row, false)
    return withRow(rowKey(row), false, async () => {
      if (!householdId) return { error: null, refreshed: true }
      const mine =
        stockState?.purchases.filter((item) => item.foodId === row.foodId && row.purchaseWeeks.includes(item.listWeek)) ?? []
      if (mine.some((purchase) => purchase.touched)) return { error: TOUCHED_MESSAGE, refreshed: true }
      const failures: string[] = []
      for (const purchase of mine) {
        const { error } = await undoPurchase(householdId, purchase.itemId)
        if (error) failures.push(error.message)
      }
      const refreshed = await refreshStock()
      if (failures.length === 0) return { error: null, refreshed }
      const undone = mine.length - failures.length
      const prefix = undone > 0 ? `Se han deshecho ${undone} de ${mine.length} compras. ` : ''
      return { error: `${prefix}${failures[0]}`, refreshed }
    })
  }

  // Marcar o desmarcar mueve la fila de grupo al instante, así que el foco que tenía se pierde: pasa a la
  // casilla pendiente vecina (o a la propia fila si vuelve a su tienda) y se avisa del cambio.
  function neighbourCheckbox(key: string): string | null {
    const boxes = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-pending-food]') ?? []).filter(
      (box) => box.closest('[inert]') === null,
    )
    const index = boxes.findIndex((box) => box.dataset.pendingFood === key)
    return (boxes[index + 1] ?? boxes[index - 1])?.dataset.pendingFood ?? null
  }

  const without = (key: string) => (now: string[]) => now.filter((id) => id !== key)

  // La fila que llega a su grupo entra con una animación corta, y se deja de marcar al acabar.
  function markEntering(key: string) {
    setEntering((now) => [...now, key])
    setTimeout(() => setEntering(without(key)), ENTER_MS)
  }

  function cancelSettling(key: string) {
    const timer = settleTimers.current.get(key)
    if (timer !== undefined) clearTimeout(timer)
    settleTimers.current.delete(key)
    setSettling(without(key))
    setLeaving(without(key))
    if (focusFromRow.current === key) {
      focusFromRow.current = null
      focusAfterMove.current = null
    }
  }

  // La fila marcada se pliega y baja a «Comprado», y se avisa. Cada paso sustituye al temporizador anterior, así que
  // cancelar en cualquier punto corta la cadena.
  function leaveRow(row: Row, next: string | null = null) {
    const key = rowKey(row)
    setLeaving((now) => [...now, key])
    settleTimers.current.set(
      key,
      setTimeout(() => {
        settleTimers.current.delete(key)
        focusAfterMove.current = next ?? neighbourCheckbox(key)
        focusFromRow.current = key
        setSettling(without(key))
        setLeaving(without(key))
        markEntering(key)
        setAnnouncement(`${row.name}, comprado.`)
      }, LEAVE_MS),
    )
  }

  // Pasada la espera, la fila se va de su tienda.
  function startSettleTimer(row: Row) {
    settleTimers.current.set(rowKey(row), setTimeout(() => leaveRow(row), SETTLE_MS))
  }

  // Dónde entra lo que se compra: con lo que ya hay de ese alimento (issue 307).
  const placeOf = (food: Food) => purchaseLocation(food, stockState?.stock ?? [])

  async function toggle(row: Row, checked: boolean) {
    const food = foods.get(row.foodId)
    const key = rowKey(row)
    if (!food || busyRef.current.has(key)) return
    if (checked) {
      cancelSettling(key)
      // Si aún no había bajado, el foco no se ha movido y no hay nada que avisar.
      const wasSettling = settling.includes(key)
      focusAfterMove.current = key
      setNotice(null)
      setAnnouncement(wasSettling ? '' : `${row.name} vuelve a la lista.`)
      // La fila vuelve a su tienda al momento: su hueco se abre desde ya.
      if (!wasSettling) markEntering(key)
      if (!(await unbuy(row))) {
        // El error de la fila está en «Comprado»: se abre para que se vea.
        setAnnouncement('')
        setBoughtOpen(true)
      }
      return
    }
    // «A gusto» (sin cantidad en la fila) no se marca a ciegas: inventar los gramos del paso de compra
    // metería en stock algo que nadie ha comprado (issue 305). Se pide la cantidad en el editor de la fila.
    if (!row.presence && row.toBuy === null) {
      setOpenPanel({ key, panel: 'edit' })
      return
    }
    setOpenPanel((now) => (now?.key === key ? null : now))
    // La fila se queda en su sitio, marcada, hasta que pasa la espera.
    setSettling((now) => [...now, key])
    if (await buy(row, row.toBuy?.grams ?? 0, placeOf(food))) startSettleTimer(row)
    else cancelSettling(key)
  }

  // Compra desde el editor de la fila: no se mueve hasta que guarda, para no perder lo escrito si falla. Si con eso
  // queda comprada, se pliega y baja como al marcarla.
  async function buyFromEditor(row: Row, grams: number): Promise<boolean> {
    const key = rowKey(row)
    const food = foods.get(row.foodId)
    if (!food || busyRef.current.has(key)) return false
    const next = neighbourCheckbox(key)
    const completes = !row.checked && !row.presence && row.toBuy !== null && grams >= row.toBuy.grams
    const hold = completes ? setSettling : setHeldRows
    hold((now) => [...now, key])
    let done = false
    try {
      done = await buy(row, grams, placeOf(food))
    } finally {
      if (!completes) setHeldRows(without(key))
      else if (done) leaveRow(row, next)
      else cancelSettling(key)
    }
    if (done && !completes) {
      focusAfterMove.current = next
      setAnnouncement(`${row.name}, comprado.`)
    }
    return done
  }

  // Quitar un producto de la casa de la lista es dejar de llevar su «hay / no hay»: se borra del catálogo de la casa.
  // Un producto de la casa se quita con «Deshacer»: desaparece ya y se borra cuando se va el aviso.
  function removeHousehold(row: Row) {
    const key = rowKey(row)
    if (busyRef.current.has(key)) return
    setRowError(key, null)
    setNotice(null)
    removal.request({ foodId: row.foodId, key, name: row.name })
    // El botón desaparece con la fila: el foco va al aviso, a un tabulador de «Deshacer».
    removalNoticeRef.current?.focus({ preventScroll: true })
  }

  // Cuánto comprar de un producto de casa: se guarda en su «hay / no hay» y se recarga lo de casa.
  async function setWanted(row: Row, quantity: number | null): Promise<string | null> {
    if (!householdId) return null
    const { error } = await setHouseholdQuantity(householdId, row.foodId, quantity)
    if (error) return error.message
    await refreshHousehold()
    return null
  }

  function undoRemoval() {
    const item = removal.undo()
    if (!item) return
    focusAfterMove.current = item.key
    markEntering(item.key)
  }

  // Quitar lo añadido a mano de un alimento: se borran sus extras hasta esta lista; lo que pida el plan sigue.
  async function removeExtras(row: Row) {
    if (!householdId || !statics) return
    const key = rowKey(row)
    if (busyRef.current.has(key)) return
    busyRef.current.add(key)
    setRowError(key, null)
    setBusy(key, true)
    focusAfterMove.current = neighbourCheckbox(key)
    try {
      const { error } = await removeShoppingExtras(householdId, row.foodId, statics.range.mondays[statics.range.mondays.length - 1])
      if (error) return setRowError(key, { message: error.message, stockLink: false })
      setNotice(`${row.name}, quitado de la lista.`)
      await refreshStock()
    } finally {
      busyRef.current.delete(key)
      setBusy(key, false)
    }
  }

  // «Esta vez no»: la fila sale de la lista de esa semana de compra sin tocar stock ni dieta; el aviso lo deshace.
  async function skipRow(row: Row) {
    if (!householdId) return
    const key = rowKey(row)
    if (busyRef.current.has(key)) return
    busyRef.current.add(key)
    setRowError(key, null)
    setBusy(key, true)
    const next = neighbourCheckbox(key)
    try {
      const { error } = await addShoppingSkip(householdId, row.foodId, row.listWeek)
      if (error) return setRowError(key, { message: error.message, stockLink: false })
      focusAfterMove.current = next
      setNotice(null)
      // Se pliega antes de salir de la lista. El aviso, con su «Deshacer», sale cuando ya se ha plegado.
      setLeaving((now) => [...now, key])
      await new Promise((resolve) => setTimeout(resolve, LEAVE_MS))
      setJustSkipped({ foodId: row.foodId, listWeek: row.listWeek, name: row.name })
      await refreshStock()
    } finally {
      setLeaving(without(key))
      busyRef.current.delete(key)
      setBusy(key, false)
    }
  }

  async function unskipRow(row: Pick<Row, 'foodId' | 'listWeek' | 'name'>) {
    if (!householdId) return
    const key = rowKey(row)
    if (busyRef.current.has(key)) return
    busyRef.current.add(key)
    setBusy(key, true)
    try {
      const { error } = await removeShoppingSkip(householdId, row.foodId, row.listWeek)
      setJustSkipped((now) => (now && rowKey(now) === key ? null : now))
      if (error) return setNotice(error.message)
      focusAfterMove.current = key
      await refreshStock(() => markEntering(key))
    } finally {
      busyRef.current.delete(key)
      setBusy(key, false)
    }
  }

  // La importación se equivocó de alimento: se cambia en toda la dieta y la lista se recalcula entera.
  async function swapFood(row: Row, to: Food): Promise<string | null> {
    if (!householdId) return null
    const { error } = await replaceDietFood(householdId, row.foodId, to.id)
    if (error) return error.message
    setNotice(`${row.name} cambiado por ${to.name} en la dieta.`)
    reload()
    return null
  }

  // Cambiar el comercio de un alimento: se guarda y la lista se recalcula con el alimento cambiado (la fila pasa de
  // grupo sin recargar). Devuelve el error, que la fila enseña.
  async function changeStore(row: Row, store: StoreKind): Promise<string | null> {
    if (!householdId) return null
    const key = rowKey(row)
    const next = neighbourCheckbox(key)
    const { error } = await setFoodStore(householdId, row.foodId, store)
    if (error) return error.message
    focusAfterMove.current = next
    setStatics((now) =>
      now
        ? { ...now, data: { ...now.data, foods: now.data.foods.map((food) => (food.id === row.foodId ? { ...food, store } : food)) } }
        : now,
    )
    setNotice(`${row.name} pasa a ${STORE_HEADING[store]}.`)
    return null
  }

  // «¿Cuánto trae el paquete?» (#309): se guarda en la ficha, partiendo de la recién leída para no pisar otros campos,
  // y la lista se recalcula sin recargar.
  async function savePack(foodId: string, grams: number): Promise<string | null> {
    if (!householdId) return null
    const read = await fetchFood(foodId)
    if (!read.data) return read.error?.message ?? 'Ese alimento ya no existe. Recarga la lista.'
    const draft = foodToDraft(read.data)
    const input = validateFoodDraft({ ...draft, ...packChange(draft, grams) }, { envaseOptional: true })
    if (input.error) return input.error.message
    const saved = await saveFood(householdId, input.data)
    if (saved.error) return saved.error.message
    const { data: food } = await fetchFood(foodId)
    if (!food) reload()
    else setStatics((now) => now && { ...now, data: { ...now.data, foods: now.data.foods.map((other) => (other.id === foodId ? food : other)) } })
    return null
  }

  // Aceptar o quitar el equivalente de casa (mejora 87): la lista se recalcula sin recargar.
  async function setEquivalent(foodId: string, swap: NonNullable<Row['swap']>, use: boolean, key: string) {
    if (!householdId) return
    const { error } = await saveFoodSwap(householdId, foodId, swap.foodId, use, swap.available)
    if (error) return setRowErrors((now) => ({ ...now, [key]: { message: error.message, stockLink: false } }))
    const next = { foodId, useFoodId: swap.foodId, accepted: use, rejectedGrams: use ? 0 : swap.available }
    setStatics((now) => now && { ...now, data: { ...now.data, swaps: [...(now.data.swaps ?? []).filter((item) => item.foodId !== foodId), next] } })
    setNotice(use ? `Se usará ${swap.name} de casa.` : `No se usará ${swap.name}.`)
  }

  const isChecked = (row: Row) => optimistic[rowKey(row)] ?? row.checked
  const isBought = (row: Row) => (settling.includes(rowKey(row)) ? false : heldRows.includes(rowKey(row)) ? row.checked : isChecked(row))
  const { pending, done: doneStores } = splitBought(list.stores, isBought)
  const { pending: pendingWeeks, done: doneWeeks } = splitFreshWeeks(list.freshWeeks, isBought)
  const done = [...doneStores, ...doneWeeks].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const total =
    list.stores.reduce((sum, group) => sum + group.rows.length, 0) +
    list.freshWeeks.reduce((sum, week) => sum + week.rows.length, 0)
  const nothingPending = pending.length === 0 && pendingWeeks.length === 0
  const personNames = new Map(statics.views.flatMap(({ view }) => view.people.map(({ member }) => [member.userId, member.displayName] as const)))
  // Un grupo entero que se va o que llega: se anima él, no cada fila.
  const allIn = (rows: readonly Row[], keys: readonly string[]) => rows.length > 0 && rows.every((row) => keys.includes(rowKey(row)))
  const renderRow = (row: Row, pendingGroup = true, withStore = !pendingGroup, group: readonly Row[] = []) => {
    const food = foods.get(row.foodId)
    const key = rowKey(row)
    return food ? (
      <ShoppingRow
        key={key}
        row={row}
        food={food}
        checked={isChecked(row)}
        busy={busyRows.includes(key)}
        marginPct={shownMargin}
        error={rowErrors[key] ?? null}
        pendingId={pendingGroup ? key : undefined}
        leaving={leaving.includes(key) && !allIn(group, leaving)}
        entering={entering.includes(key) && !allIn(group, entering)}
        storeLabel={withStore ? STORE_HEADING[row.store] : undefined}
        scope={scope}
        panel={openPanel?.key === key ? openPanel.panel : null}
        onPanel={(panel) => setOpenPanel((now) => (panel === null ? (now?.key === key ? null : now) : { key, panel }))}
        onDismissError={() => setRowError(key, null)}
        onToggle={() => void toggle(row, isChecked(row))}
        onRemove={row.household ? () => removeHousehold(row) : row.notes.includes('extra') ? () => void removeExtras(row) : undefined}
        onSkip={row.household ? undefined : () => void skipRow(row)}
        swapChoices={row.household ? undefined : swapChoices}
        onSwap={row.household ? undefined : (to) => swapFood(row, to)}
        onChangeStore={(store) => changeStore(row, store)}
        onSetWanted={row.household ? (quantity) => setWanted(row, quantity) : undefined}
        onSavePack={row.household ? undefined : (grams) => savePack(row.foodId, grams)}
        onCreateFood={createFromRow}
        onUseEquivalent={row.swap ? (use) => void setEquivalent(row.foodId, row.swap!, use, key) : undefined}
        onBuy={(grams) => buyFromEditor(row, grams)}
        personNames={personNames}
      />
    ) : null
  }
  const hasMeals = statics.views.some(({ view }) => view.menu.length > 0)
  // Con dieta esta semana pero ya cubierta: solo queda lo de casa que se apuntó a mano.
  const onlyHome =
    hasMeals &&
    total > 0 &&
    [...list.stores.flatMap((group) => group.rows), ...list.freshWeeks.flatMap((week) => week.rows)].every((row) => row.household)
  const withoutTarget = list.peopleWithoutTarget
  // Botón fijo de guardar la compra (mejora 68): en cuanto hay algo comprado hoy desde la lista.
  const storeBar =
    storeAll.length > 0 ? (
      <StickySaveBar>
        <Button
          asChild
          className="w-full"
          aria-label={toStore.length > 0 ? `Guardar la compra, quedan ${toStore.length} por colocar` : 'Guardar la compra, todo en su sitio'}
        >
          <Link to={storeShoppingPath(monday, scope)}>{toStore.length > 0 ? `Guardar la compra (${toStore.length})` : 'Guardar la compra'}</Link>
        </Button>
      </StickySaveBar>
    ) : null

  return (
    <>
      {/* Siempre montada y en el mismo sitio: así se anuncia al volver del alimento nuevo. */}
      <p role="status" aria-live="polite" className="sr-only">
        {newFood.announcement}
      </p>
      {newFood.creating && (
        <QuickFoodForm
          initial={quickFoodDraft({
            name: newFood.prefill.name,
            mercadonaProduct: newFood.prefill.product ?? null,
            skipNameSearch: newFood.prefill.manual,
            store: readLastStore(ALL_STORES, quickFoodDraft().store),
          })}
          backLabel="Volver a la compra"
          context="Para la lista de la compra"
          busy={newFood.busy}
          error={newFood.error}
          submitLabel={newAmount ? 'Guardar y añadir' : undefined}
          extra={
            newAmount
              ? (draft) => (
                  <NewFoodAmountField
                    draft={draft}
                    amount={newAmount}
                    onChange={(amount) => {
                      setAmountError(null)
                      setNewAmount(amount)
                    }}
                    error={amountError}
                  />
                )
              : undefined
          }
          onSubmit={(draft, input) => {
            if (newAmount) {
              const { grams, label } = newFoodGrams(draft, newAmount)
              if (grams === 'invalid') return setAmountError('Escribe una cantidad mayor que 0.')
              toAdd.current = { grams, label }
            }
            rememberStore(draft.store)
            void newFood.save(input)
          }}
          onSwitchToHome={(name) => {
            newFood.cancel()
            openAdd({ kind: 'manual', name, choice: 'home' })
          }}
          onCancel={newFood.cancel}
        />
      )}
      <div hidden={newFood.creating}>
      {header}
      {loadError && <PlanLoadError message={loadError} onRetry={reload} />}
      {addSheet && !pastWeek && (
        <AddSheet
          key={addSheet.key}
          householdId={householdId}
          open={!newFood.creating && !addSheet.closed}
          start={addSheet.start}
          foods={[...foods.values()]}
          listWeek={statics.range.mondays[0]}
          onFoodAdded={async () => void (await refreshStock())}
          onHouseholdAdded={async (foodId) => {
            // Volver a apuntar lo que se acaba de quitar es deshacerlo.
            if (removal.pending?.foodId === foodId) removal.undo()
            await refreshHousehold()
          }}
          onCreateFood={(prefill) => {
            setNewAmount(EMPTY_AMOUNT)
            setAmountError(null)
            toAdd.current = null
            newFood.create(prefill, (food) => void addCreated(food))
          }}
          // Sigue montada al cerrar para que se vea salir; al abrirla otra vez cambia la clave y empieza de cero.
          onClose={() => setAddSheet((now) => now && { ...now, closed: true })}
        />
      )}
      {pastWeek ? (
        <Card>
          <CardTitle>La semana del {formatWeekRange(monday)} ya pasó</CardTitle>
          <CardDescription>La lista solo cubre los días que quedan. Mira la semana en curso.</CardDescription>
          <Button type="button" variant="outline" onClick={() => goToWeek(thisMonday)}>
            Ir a esta semana
          </Button>
        </Card>
      ) : !hasMeals && total === 0 ? (
        <Card>
          <CardTitle>No hay dieta para esta semana</CardTitle>
          <CardDescription>Importa la dieta para saber qué comprar.</CardDescription>
          <Button asChild>
            <Link to={ROUTES.importDiet}>Importar dieta</Link>
          </Button>
        </Card>
      ) : (
        <div ref={(node) => { listRef.current = node; if (node) setLoaded(true) }} className={cn('flex flex-col gap-3', firstLoad && 'stagger-in')}>
          {withoutTarget.length > 0 && (
            <div role="status" className="flex gap-2 rounded-card bg-warning-soft p-3 text-[13.5px] text-warning-foreground">
              <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
              <p>
                {withoutTarget.map(({ name, userId }, index) => (
                  <span key={userId}>
                    {index > 0 && ', '}
                    <strong>
                      <Link to={profilePath(userId)} className="underline">
                        {name}
                      </Link>
                    </strong>
                  </span>
                ))}{' '}
                {withoutTarget.length === 1 ? 'no tiene medidas' : 'no tienen medidas'}: sus raciones principales no
                están en la lista.
              </p>
            </div>
          )}
          {total === 0 && (
            <Card role="status" className="items-center text-center">
              <span className="flex size-14 items-center justify-center rounded-sheet bg-secondary text-primary">
                <ShoppingCart className="size-7" strokeWidth={1.9} aria-hidden />
              </span>
              <CardTitle>Nada que comprar esta semana</CardTitle>
              <CardDescription>
                Lo de la dieta ya lo tienes en casa. Si te falta algo más —fruta, limpieza, lo que sea— apúntalo aquí.
              </CardDescription>
              <Button type="button" onClick={() => openAdd()}>
                <Plus strokeWidth={1.9} aria-hidden />
                Añadir a la lista
              </Button>
            </Card>
          )}
          {onlyHome && (
            <Card role="status" className="flex-row items-start gap-3 p-3.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-secondary text-primary">
                <Check className="size-5" strokeWidth={1.9} aria-hidden />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <strong className="text-body font-bold">Lo de la dieta ya lo tienes</strong>
                <span className="text-label font-normal text-muted-foreground">
                  Esta semana no hace falta comprar comida. Abajo, lo de casa que apuntaste.
                </span>
              </span>
            </Card>
          )}
          {total > 0 && nothingPending && (
            <Card>
              <CardTitle>Ya está todo comprado</CardTitle>
              <CardDescription>No te falta nada de esta lista.</CardDescription>
            </Card>
          )}
          {pending.map((group) => {
            const folded = foldedStores.includes(group.store)
            return (
              <FoldAway key={group.store} out={allIn(group.rows, leaving)} entering={allIn(group.rows, entering)} outClassName="-mb-3">
              <FoldSection
                id={`store-${group.store}`}
                icon={<StoreIcon store={group.store} />}
                title={STORE_HEADING[group.store]}
                summary={`faltan ${group.rows.length}`}
                bleed
                open={!folded}
                onToggle={() =>
                  setFoldedStores((now) => (folded ? now.filter((store) => store !== group.store) : [...now, group.store]))
                }
              >
                {group.store === 'mercadona' && (
                  <Link to={ROUTES.receipt} state={backFrom(ROUTES.shopping, 'Compra')} className={cn(TEXT_LINK, 'px-3.5')}>
                    Tengo el ticket
                  </Link>
                )}
                {group.aisles ? (
                  group.aisles.map((aisle) => (
                    <FoldAway key={aisle.id ?? 'other'} out={allIn(aisle.rows, leaving) && !allIn(group.rows, leaving)} entering={allIn(aisle.rows, entering) && !allIn(group.rows, entering)}>
                      <section aria-label={aisle.name} className="pt-2">
                        <h3 className="px-3.5 text-label text-muted-foreground">{aisle.name}</h3>
                        <ul className={ROW_LIST}>
                          {aisle.rows.map((row) => renderRow(row, true, false, allIn(group.rows, leaving) || allIn(group.rows, entering) ? group.rows : aisle.rows))}
                        </ul>
                      </section>
                    </FoldAway>
                  ))
                ) : (
                  <ul className={cn(ROW_LIST, 'pt-1')}>{group.rows.map((row) => renderRow(row, true, false, group.rows))}</ul>
                )}
              </FoldSection>
              </FoldAway>
            )
          })}
          {pendingWeeks.map((week) => {
            const folded = foldedWeeks.includes(week.monday)
            const range = formatDateRange(week.monday, addDays(week.monday, 6))
            return (
              <FoldAway key={week.monday} out={allIn(week.rows, leaving)} entering={allIn(week.rows, entering)} outClassName="-mb-3">
              <FoldSection
                id={`week-${week.monday}`}
                icon={<CalendarDays className="size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />}
                title={week.week ? `Compra de la semana ${week.week}` : `Compra del ${range}`}
                summary={`faltan ${week.rows.length}`}
                bleed
                open={!folded}
                onToggle={() =>
                  setFoldedWeeks((now) => (folded ? now.filter((monday) => monday !== week.monday) : [...now, week.monday]))
                }
              >
                <p className="px-3.5 pb-1 text-label font-normal text-muted-foreground">
                  <span className="tabular-nums">{range}</span> · se compra esa semana para que llegue fresco
                </p>
                <ul className={cn(ROW_LIST, 'pt-1')}>{week.rows.map((row) => renderRow(row, true, true, week.rows))}</ul>
              </FoldSection>
              </FoldAway>
            )
          })}
          {done.length > 0 && (
            <FoldAway out={false} entering={allIn(done, entering)}>
            <FoldSection
              id="bought"
              icon={<ShoppingBasket className="size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />}
              title={`Comprado (${done.length})`}
              bleed
              open={boughtOpen}
              onToggle={() => setBoughtOpen((now) => !now)}
            >
              <ul className={cn(ROW_LIST, 'pt-1')}>{done.map((row) => renderRow(row, false, true, done))}</ul>
            </FoldSection>
            </FoldAway>
          )}
          {list.skipped.length > 0 && (
            <FoldSection
              id="skipped"
              icon={<Ban className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />}
              title={`No lo compras (${list.skipped.length})`}
              open={skippedOpen}
              onToggle={() => setSkippedOpen((now) => !now)}
            >
              <ul className="flex flex-col pt-1">
                {list.skipped.map((row) => {
                  const key = rowKey(row)
                  return (
                    <li key={key} className="flex min-h-11 items-center justify-between gap-2 text-body">
                      <span className="min-w-0 break-words">
                        {row.name}
                        {row.listWeek !== statics.range.mondays[0] && (
                          <span className="tabular-nums text-muted-foreground"> · semana del {formatDateRange(row.listWeek, addDays(row.listWeek, 6))}</span>
                        )}
                      </span>                      <Button
                        type="button"
                        variant="ghost"
                        className="shrink-0 text-primary"
                        disabled={busyRows.includes(key)}
                        aria-label={`Deshacer: comprar ${row.name}${row.listWeek !== statics.range.mondays[0] ? ` (semana del ${formatDateRange(row.listWeek, addDays(row.listWeek, 6))})` : ''}`}
                        onClick={() => void unskipRow(row)}
                      >
                        Deshacer
                      </Button>
                    </li>
                  )
                })}
              </ul>
            </FoldSection>
          )}
          {list.covered.length + list.coveredMeals.length > 0 && (
            <FoldSection
              id="covered"
              icon={<House className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />}
              title={`Ya lo tienes en casa (${list.covered.length + list.coveredMeals.length})`}
              open={coveredOpen}
              onToggle={() => setCoveredOpen((now) => !now)}
            >
              {list.coveredMeals.length > 0 && (
                <ul aria-label="Platos ya cocinados" className="flex flex-col border-b border-border py-1">
                  {list.coveredMeals.map((meal) => (
                    <li key={`${meal.date}|${meal.meal}|${meal.dishId}`} className="flex min-h-11 items-center text-body">
                      <span className="min-w-0 break-words tabular-nums">
                        {dishNames.get(meal.dishId) ?? 'Plato'}
                        <span className="text-muted-foreground">
                          {' '}· {mealDayText(meal, todayISO())} · {meal.servings} {meal.servings === 1 ? 'ración' : 'raciones'}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <ul className="flex flex-col pt-1">
                {list.covered.map((item) => (
                  <li key={item.foodId} className="flex min-h-11 items-center justify-between gap-2 text-body">
                    <span className="min-w-0 break-words">
                      {item.name}
                      {item.via && <span className="text-muted-foreground"> · con {item.via.name}</span>}
                      {item.uses && (
                        <span className="block text-label font-normal text-muted-foreground">{coveredUsesText(item.uses, todayISO())}</span>
                      )}
                    </span>
                    {item.renewable && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="shrink-0 text-primary"
                        aria-label={`He comprado más: ${item.name}`}
                        onClick={() => void renewPresence(item.foodId, item.name)}
                      >
                        He comprado más
                      </Button>
                    )}
                    {item.via && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="shrink-0 text-primary"
                        aria-label={`No usar ${item.via.name} por ${item.name}`}
                        onClick={() => void setEquivalent(item.foodId, item.via!, false, item.foodId)}
                      >
                        No usar
                      </Button>
                    )}
                    <span className="tabular-nums text-muted-foreground">
                      {item.present ? 'Hay' : purchaseAmountText({ grams: item.inStock + (item.via?.grams ?? 0), units: null, unitName: null })}
                    </span>
                  </li>
                ))}
              </ul>
            </FoldSection>
          )}
          {marginPct !== null && (
            <Link to={`${ROUTES.more}${MARGIN_HASH}`} className={cn(TEXT_LINK, 'self-start tabular-nums')}>
              Margen de compra: {marginPct} %
            </Link>
          )}
          {storeBar}
        </div>
      )}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <FloatingNotice message={notice} onDismiss={() => setNotice(null)} className="mt-3" />
      <FloatingNotice
        message={renewed ? `${renewed.name}: apuntada la compra.` : null}
        onUndo={
          renewed
            ? () => {
                renewed.undo()
                setRenewed(null)
              }
            : undefined
        }
        onDismiss={() => setRenewed(null)}
        className="mt-3"
      />
      <FloatingNotice
        message={justSkipped ? `${justSkipped.name}, esta vez no.` : null}
        onUndo={justSkipped ? () => void unskipRow(justSkipped) : undefined}
        onDismiss={() => setJustSkipped(null)}
        className="mt-3"
      />
      <FloatingNotice
        ref={removalNoticeRef}
        message={removal.pending ? `Quitado ${removal.pending.name} de la lista` : null}
        onUndo={removal.pending ? undoRemoval : undefined}
        onDismiss={() => void removal.commit()}
        className="mt-3"
      />
      </div>
    </>
  )
}

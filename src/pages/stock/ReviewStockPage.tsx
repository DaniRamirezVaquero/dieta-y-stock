import { useMemo, useState } from 'react'
import { Link, useBlocker, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { ReviewStockSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { SearchBox } from '@/components/SearchBox'
import { DrawnCheck } from '@/components/DrawnCheck'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card, CardDescription } from '@/components/ui/card'
import { LOCATION_LABEL, options, type StorageLocation } from '@/lib/catalogLabels'
import { todayISO } from '@/lib/dates'
import { matchFoods } from '@/lib/foodAppearances'
import { setFoodPresence } from '@/lib/foodPresence'
import { setStockQuantity, type StockItem } from '@/lib/stock'
import { reviewChanges, reviewSections, type ReviewFilter } from '@/lib/stockReview'
import { LOCATION_IN, presentFoods } from '@/lib/stockView'
import { isString, usePersistedState } from '@/lib/usePersistedState'
import { ROUTES } from '@/routes/paths'
import { PlanLoadError } from '../plan/PlanLoadError'
import { PresenceReviewRow } from './PresenceReviewRow'
import { ReviewRow } from './ReviewRow'
import { stockItemName, useStockData } from './useStockData'

const FILTER_PARAM = 'sitio'
const FILTER_OPTIONS: Array<{ value: ReviewFilter; label: string }> = [
  { value: 'all', label: 'Todo' },
  ...options(LOCATION_LABEL),
]
const isFilter = (value: string | null): value is ReviewFilter =>
  value === 'all' || (value !== null && value in LOCATION_LABEL)

type Section = { title: string; rows: ReturnType<typeof reviewSections>['opened'] }

const changesNoun = (count: number) => (count === 1 ? '1 cambio' : `${count} cambios`)
const changesText = (count: number) => (count === 1 ? 'Guardar 1 cambio' : `Guardar ${count} cambios`)

// Repasar el stock (fase 18, «Revisar la despensa»): corrige lo que queda de cada envase en una sola lista. Los −/+ y «Se acabó» cambian un
// borrador; nada se apunta hasta «Guardar», y lo que baja queda como consumido.
export function ReviewStockPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const [params, setParams] = useSearchParams()
  const { data, loadError, reload } = useStockData(householdId)
  // Cada cambio guarda la cantidad de la que partía: si el stock cambia por debajo (otra persona), el cambio se descarta.
  const [pending, setPending] = useState<ReadonlyMap<string, { base: number; quantity: number }>>(new Map())
  // Alimentos «hay / no hay» marcados como acabados, aún sin guardar.
  const [pendingGone, setPendingGone] = useState<ReadonlySet<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [message, setMessage] = useState<{ kind: 'saved' | 'failed'; text: string } | null>(null)
  const [search, setSearch] = usePersistedState('stockReview:search', '', { parse: (raw) => (isString(raw) ? raw : undefined) })
  const query = search.trim()
  const searching = query !== ''
  const requested = params.get(FILTER_PARAM)
  // Con texto se busca en todos los sitios: el filtro no cuenta.
  const filter: ReviewFilter = !searching && isFilter(requested) ? requested : 'all'
  const today = todayISO()

  const draft = useMemo(() => {
    const current = new Map<string, number>()
    for (const item of data?.items ?? []) {
      const change = pending.get(item.id)
      if (change && change.base === item.quantity) current.set(item.id, change.quantity)
    }
    return current
  }, [data, pending])
  const changes = useMemo(() => (data ? reviewChanges(data.items, draft) : []), [data, draft])
  const present = useMemo(() => (data ? presentFoods(data.foods.values(), data.presence, 'all') : []), [data])
  // Solo cuenta lo marcado que sigue habiendo (otra persona puede haberlo quitado ya).
  const gone = useMemo(() => present.filter((food) => pendingGone.has(food.id)), [present, pendingGone])
  const changeCount = changes.length + gone.length
  const hasChanges = changeCount > 0
  // Con cambios sin guardar, salir de la pantalla pide confirmación (cambiar el filtro no sale: misma ruta).
  const blocker = useBlocker(({ currentLocation, nextLocation }) => hasChanges && currentLocation.pathname !== nextLocation.pathname)
  const changeCountByLocation = useMemo(() => {
    const counts = new Map<StorageLocation, number>()
    const changed = [
      ...changes.map((change) => data?.items.find((item) => item.id === change.itemId)?.location),
      ...gone.map((food) => food.location),
    ]
    for (const where of changed) if (where) counts.set(where, (counts.get(where) ?? 0) + 1)
    return counts
  }, [changes, gone, data])
  const outsideFilter = filter === 'all' ? 0 : changeCount - (changeCountByLocation.get(filter) ?? 0)
  const breakdown =
    changeCountByLocation.size > 1 || outsideFilter > 0
      ? [...changeCountByLocation].map(([where, count]) => `${count} ${LOCATION_IN[where]}`).join(' · ')
      : null
  const sections: Section[] = data
    ? (() => {
        const grouped = reviewSections(data.items, filter, (item) => stockItemName(item, data))
        const found = (rows: StockItem[]) =>
          searching
            ? matchFoods(
                rows.map((item) => ({ item, name: stockItemName(item, data) })),
                query,
              ).map(({ item }) => item)
            : rows
        return [
          { title: 'Envases abiertos', rows: found(grouped.opened) },
          { title: 'Platos preparados', rows: found(grouped.prepared) },
          { title: 'Cerrados', rows: found(grouped.closed) },
        ]
      })()
    : []
  const presentHere = (searching ? matchFoods(present, query) : present).filter(
    (food) => filter === 'all' || food.location === filter,
  )
  const isEmpty = data !== null && presentHere.length === 0 && sections.every((section) => section.rows.length === 0)

  const original = (id: string) => data?.items.find((item) => item.id === id)?.quantity
  const setQuantity = (id: string, quantity: number) => {
    setMessage(null)
    setConfirmDiscard(false)
    setPending((previous) => {
      const next = new Map(previous)
      const base = original(id)
      if (base === undefined || quantity === base) next.delete(id)
      else next.set(id, { base, quantity })
      return next
    })
  }

  const toggleGone = (foodId: string) => {
    setMessage(null)
    setConfirmDiscard(false)
    setPendingGone((previous) => {
      const next = new Set(previous)
      if (!next.delete(foodId)) next.add(foodId)
      return next
    })
  }
  const discard = () => {
    setPending(new Map())
    setPendingGone(new Set())
    setConfirmDiscard(false)
  }

  async function save() {
    if (!householdId || saving) return
    setSaving(true)
    setMessage(null)
    const failed = new Set<string>()
    for (const change of changes) {
      const { error } = await setStockQuantity(householdId, change.itemId, change.quantity, change.reason)
      if (error) failed.add(change.itemId)
    }
    for (const food of gone) {
      const { error } = await setFoodPresence(householdId, food.id, false)
      if (error) failed.add(food.id)
    }
    const reloaded = await reload()
    setPending((previous) => new Map([...previous].filter(([id]) => failed.has(id))))
    setPendingGone((previous) => new Set([...previous].filter((id) => failed.has(id))))
    setMessage(
      !reloaded
        ? { kind: 'failed', text: 'Se ha guardado, pero no se ha podido recargar la lista. Recarga la pantalla antes de seguir.' }
        : failed.size === 0
        ? { kind: 'saved', text: 'Guardado.' }
        : {
            kind: 'failed',
            text:
              failed.size === 1
                ? 'No se ha podido guardar 1 cambio. Vuelve a intentarlo.'
                : `No se han podido guardar ${failed.size} cambios. Vuelve a intentarlo.`,
          },
    )
    setSaving(false)
  }

  return (
    <>
      <BackLink to={ROUTES.stock} label="Stock" />
      <PageHeader title="Repasar el stock" subtitle="Corrige lo que queda; se apunta como consumido." />
      <div className="flex flex-col gap-2">
        <SearchBox label="Buscar para repasar" value={search} onChange={setSearch} />
        {!searching && (
          <Segmented
            label="Ubicación"
            options={FILTER_OPTIONS}
            value={filter}
            onChange={(next) => setParams({ [FILTER_PARAM]: next }, { replace: true, preventScrollReset: true })}
          />
        )}
        {!data && !loadError && <ReviewStockSkeleton />}
        {loadError && <PlanLoadError message={loadError} onRetry={() => void reload()} />}
        {isEmpty && (
          <Card>
            <CardDescription>
              {searching
                ? `No tienes «${query}».`
                : filter === 'all'
                  ? 'No hay nada en casa.'
                  : `No hay nada ${LOCATION_IN[filter]}.`}
            </CardDescription>
            <Button asChild variant="outline">
              <Link to={ROUTES.newStock}>{searching ? 'Añadir al stock' : 'Añadir'}</Link>
            </Button>
          </Card>
        )}
        {data &&
          sections.map(
            (section) =>
              section.rows.length > 0 && (
                <section key={section.title} className="flex flex-col gap-2">
                  <h2 className="mt-3 text-section">{section.title}</h2>
                  <ul className="flex flex-col gap-2">
                    {section.rows.map((item) => (
                      <ReviewRow
                        key={item.id}
                        item={item}
                        name={stockItemName(item, data)}
                        food={item.foodId === null ? undefined : data.foods.get(item.foodId)}
                        draft={draft.get(item.id) ?? null}
                        showLocation={filter === 'all'}
                        today={today}
                        disabled={saving}
                        onChange={(quantity) => setQuantity(item.id, quantity)}
                      />
                    ))}
                  </ul>
                </section>
              ),
          )}
        {presentHere.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="mt-3 text-section">A ojo (hay o no hay)</h2>
            <ul className="flex flex-col gap-2">
              {presentHere.map((food) => (
                <PresenceReviewRow
                  key={food.id}
                  name={food.name}
                  thumbnailUrl={food.mercadonaProduct?.thumbnailUrl ?? null}
                  location={filter === 'all' ? food.location : null}
                  finished={pendingGone.has(food.id)}
                  disabled={saving}
                  onToggle={() => toggleGone(food.id)}
                />
              ))}
            </ul>
          </section>
        )}
        <StickySaveBar
          above={
            <>
              <p role="status" className="rounded-card bg-card p-3 text-body shadow-flotante empty:hidden dark:ring-1 dark:ring-border">
                {message?.kind === 'saved' ? (
                  <span className="flex items-center gap-2">
                    <DrawnCheck className="text-primary" />
                    {message.text}
                  </span>
                ) : null}
              </p>
              <p role="alert" className="rounded-card bg-card p-3 text-body text-destructive shadow-flotante empty:hidden dark:ring-1 dark:ring-border">
                {message?.kind === 'failed' ? message.text : null}
              </p>
            </>
          }
        >
          {blocker.state === 'blocked' ? (
            <>
              <p className="px-1 text-body">¿Salir sin guardar {changesNoun(changeCount)}?</p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1" onClick={() => blocker.reset()}>
                  Seguir aquí
                </Button>
                <Button type="button" variant="destructive" className="flex-1" onClick={() => blocker.proceed()}>
                  Salir
                </Button>
              </div>
            </>
          ) : confirmDiscard ? (
            <>
              <p className="px-1 text-body">¿Descartar {changesNoun(changeCount)}?</p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1" onClick={() => setConfirmDiscard(false)}>
                  Seguir
                </Button>
                <Button type="button" variant="destructive" className="flex-1" onClick={discard}>
                  Sí, descartar
                </Button>
              </div>
            </>
          ) : (
            hasChanges && (
              <>
                {breakdown && <p className="px-1 text-xs text-muted-foreground">{breakdown}</p>}
                <div className="flex gap-2">
                  <Button type="button" className="flex-1" disabled={saving} onClick={() => void save()}>
                    {saving ? 'Guardando…' : changesText(changeCount)}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={saving}
                    onClick={() => (changeCount > 1 ? setConfirmDiscard(true) : discard())}
                  >
                    Descartar
                  </Button>
                </div>
              </>
            )
          )}
        </StickySaveBar>
      </div>
    </>
  )
}

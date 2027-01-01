import { PackageX, Pencil, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { ConfirmFinish } from '@/components/ConfirmFinish'
import { Fold } from '@/components/Fold'
import { SwapContent } from '@/components/SwapContent'
import { useLeaving } from '@/components/useLeaving'
import { backFrom, useBackTarget } from '@/components/useBackTarget'
import { StockFoodSkeleton } from '@/components/screenSkeletons'
import { ProductThumb } from '@/components/ProductThumb'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import { todayISO } from '@/lib/dates'
import { setFoodPresence } from '@/lib/foodPresence'
import { presenceAge } from '@/lib/presenceAge'
import { PresenceBadge, RenewButtons } from './PresenceRenew'
import type { StockItem } from '@/lib/stock'
import { stockRowGroups, type StockRowGroup } from '@/lib/stockRows'
import { groupByFood, type FoodStockGroup } from '@/lib/stockView'
import { ROUTES, foodPath, newStockPath, stockLocationPath } from '@/routes/paths'
import { PlanLoadError } from '../plan/PlanLoadError'
import { emptyFoodRequest } from './finishItem'
import { foodAmount, foodAmountText } from './foodAmount'
import { FinishNoticeBar } from './FinishNoticeBar'
import { FoodTotal } from './FoodTotal'
import { FoodUsesFold } from './FoodUsesFold'
import { FOOD_LOCATION_ORDER, LOCATION_ICON, fromText, whereText } from './locationView'
import { PackCard } from './PackCard'
import { UseInsteadOf } from './UseInsteadOf'
import { useFoodUses } from './useFoodUses'
import { RELOAD_FAILED, useFinish } from './useFinish'
import { useStockData } from './useStockData'

const FOOD_PHOTO_SIZE = 56
// Clave de «No queda nada» en `useFinish`: no es la de ningún envase.
const EMPTY_KEY = 'empty'
const isLocation = (value: string | null): value is StorageLocation => value !== null && value in LOCATION_LABEL
// Lo abierto primero y, los paquetes de la carnicería, por número.
const byState = (a: StockItem, b: StockItem) =>
  Number(b.openedOn !== null) - Number(a.openedOn !== null) || (a.pack?.no ?? 0) - (b.pack?.no ?? 0)

// Bajo el nombre, dónde está; con un solo sitio, con su icono.
function Whereabouts({ locations }: { locations: StorageLocation[] }) {
  const Icon = locations.length === 1 ? LOCATION_ICON[locations[0]] : null
  return (
    <p className="flex items-center gap-1.5 text-label text-muted-foreground">
      {Icon && <Icon className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />}
      {whereText(locations)}
    </p>
  )
}

// Lo que se vacía de verdad, no las filas de la base de datos: «Se vacían los 7 bricks de la nevera y la despensa.»
function emptyDetail(amount: string, locations: StorageLocation[]): string {
  const one = /^(1|~?[¼½¾]) /.test(amount)
  return `${one ? 'Se vacía' : 'Se vacían los'} ${amount} ${fromText(locations)}.`
}

// Ficha de un alimento del stock: cuánto hay y, por sitio, cada envase con lo que se puede hacer con él.
export function StockFoodPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const { foodId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const here = useLocation()
  const from = params.get('sitio')
  const target = useBackTarget({ to: isLocation(from) ? stockLocationPath(from) : ROUTES.stock, label: 'Stock' })
  const { data, loadError, reload } = useStockData(householdId)
  const { busy, notice, finish, tell, clear } = useFinish(reload)
  const today = todayISO()
  const usesData = useFoodUses(householdId, today, foodId, data?.items, data?.foods)
  const noticeRef = useRef<HTMLDivElement>(null)
  // Fila desplegada. Sin tocar nada (undefined), la primera abierta o la primera de la lista; null = todas recogidas.
  const [expanded, setExpanded] = useState<string | null | undefined>(undefined)
  // El envase acabado desaparece con su botón enfocado: el foco pasa al aviso en lugar de perderse.
  useEffect(() => {
    if (notice && document.activeElement === document.body) noticeRef.current?.focus({ preventScroll: true })
  }, [notice])

  const food = data?.foods.get(foodId)
  const [group] = data ? groupByFood(data.items.filter((item) => item.foodId === foodId), data.foods) : []
  const rows = (group?.items ?? []).toSorted(byState)
  const packs = stockRowGroups(rows, food)
  // Lo que se acaba o se tira se sigue pintando, con lo que enseñaba, hasta plegarse (issue 464).
  const leaving = useLeaving<{ row: StockRowGroup; group: FoodStockGroup }>(
    group ? packs.map((row) => ({ row, group })) : [],
    ({ row }) => row.items.map((item) => item.id),
  )

  const back = <BackLink to={target.to} label={target.label} />
  if (!data) return <>{back}{loadError ? <PlanLoadError message={loadError} onRetry={() => void reload()} /> : <StockFoodSkeleton />}</>

  if (!food) return <>{back}<p className="text-body text-muted-foreground">Este alimento ya no existe.</p></>

  // «Hay / no hay» no tiene envases: se dice si hay, no que no queda.
  const byPresence = food.stockMode === 'presence'
  const present = data.presence.get(foodId)?.inStock === true
  const shown = leaving.rows
  const shownGroup = group ?? shown[0]?.item.group
  const locations = FOOD_LOCATION_ORDER.filter((location) => shown.some(({ item }) => item.row.location === location))
  // Después de quitar una fila las demás no cambian de forma: siguen plegables y no se abre otra sola.
  const single = shown.length === 1 && !leaving.removed
  const first =
    shown.find(({ item }) => item.row.items[0].openedOn !== null) ??
    shown.find(({ item }) => item.row.location === group?.locations[0])
  // Sin tocar nada, o si la fila desplegada ya no está, la primera abierta o la primera.
  const openRow =
    expanded === null || shown.some((row) => row.key === expanded) ? expanded : leaving.removed ? null : (first?.key ?? null)
  // Desde la ficha del alimento se vuelve aquí.
  const backHere = backFrom(`${here.pathname}${here.search}`, food.name)

  // «No queda nada»: vacía de una vez todos los envases y lo «hay». Con envases no se puede deshacer (un envase vacío
  // no revive), así que pregunta antes; solo «hay / no hay» se deshace.
  const empty = () => {
    if (!householdId) return
    const request = emptyFoodRequest(householdId, rows, byPresence || present ? foodId : null)
    void finish(
      EMPTY_KEY,
      `${food.name}: ya no queda nada.`,
      async () => {
        const result = await request()
        // Si falla a medias, se enseña lo que sigue en casa.
        if (result.error) await reload()
        return result
      },
      rows.length === 0
        ? () => void finish(EMPTY_KEY, `${food.name}: vuelve a estar en casa.`, () => {
            const before = data.presence.get(foodId)
            return setFoodPresence(householdId, foodId, true, before?.listWeek ?? null, before?.changedAt ?? null)
          })
        : undefined,
    )
  }

  const presence = data.presence.get(foodId)
  const age = presenceAge(food, presence, today)
  // «Sigue habiendo» y «He comprado más» (#280): renuevan la fecha sin apagar el «hay».
  const renew = (done: string) => {
    if (!householdId) return
    const week = presence?.listWeek ?? null
    const since = presence?.changedAt ?? null
    // Sin semana: renovar no es comprar desde la lista y no borra lo añadido a mano.
    void finish(EMPTY_KEY, `${food.name}: ${done}.`, () => setFoodPresence(householdId, foodId, true), () =>
      void finish(EMPTY_KEY, `${food.name}: como estaba.`, () => setFoodPresence(householdId, foodId, true, week, since)),
    )
  }
  const freshness = age && (
    <div className="flex flex-col items-start gap-2">
      <PresenceBadge age={age} />
      <RenewButtons name={food.name} stale={age.stale} busy={busy.has(EMPTY_KEY)} onRenew={renew} />
    </div>
  )

  const nothing = !shownGroup && !byPresence
  // Abierto queda en la URL: al volver del plan el desglose sigue como estaba.
  const usesOpen = params.get('gastos') === '1'
  const uses = !food.household && (
    <FoodUsesFold
      food={food}
      state={usesData.state}
      today={today}
      open={usesOpen}
      onRetry={usesData.retry}
      onToggle={() =>
        setParams(
          (current) => {
            if (usesOpen) current.delete('gastos')
            else current.set('gastos', '1')
            return current
          },
          { replace: true, state: here.state },
        )
      }
    />
  )
  const addPath = newStockPath(food.id)

  return (
    <>
      {back}
      <div className="flex flex-col gap-4">
        <header className="flex items-center gap-3">
          <ProductThumb url={food.mercadonaProduct?.thumbnailUrl ?? null} size={FOOD_PHOTO_SIZE} fallback="icon" />
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 title={food.name} className="text-title line-clamp-2 break-words">
              {food.name}
            </h1>
            {shownGroup && <Whereabouts locations={shownGroup.locations} />}
          </div>
          {/* La ficha (cómo se gasta, cuánto dura abierto, paquete) sin pasar por Más; al volver, aquí. */}
          <Button asChild variant="outline" size="icon">
            <Link to={foodPath(food.id)} state={backHere} aria-label="Editar alimento">
              <Pencil strokeWidth={1.9} aria-hidden />
            </Link>
          </Button>
        </header>
        {loadError && <PlanLoadError message={loadError} onRetry={() => void reload()} />}
        {shownGroup && (
          <Fold out={!group} outClassName="-mb-4">
            <FoodTotal group={shownGroup} food={food} today={today}>
              {uses}
            </FoodTotal>
          </Fold>
        )}
        {nothing && (
          <Card className="overflow-hidden">
            <p className="text-section">No queda nada en casa</p>
            <p className="text-muted-foreground">Al añadirlo verás aquí cuánto hay y dónde.</p>
            <Button asChild>
              <Link to={addPath}>
                <Plus strokeWidth={1.9} aria-hidden />
                Añadir al stock
              </Link>
            </Button>
            {uses}
          </Card>
        )}
        {shownGroup && byPresence && freshness}
        {!shownGroup && byPresence && (
          <Card className="overflow-hidden">
            <p>{present ? 'Hay en casa.' : 'No hay en casa.'}</p>
            {freshness}
            {uses}
          </Card>
        )}
        {shownGroup &&
          householdId &&
          locations.map((location) => {
            const here = shown.filter(({ item }) => item.row.location === location)
            const items = rows.filter((item) => item.location === location)
            const sectionLeaving = here.every((row) => row.leaving)
            const sum = foodAmountText(shownGroup, food, sectionLeaving ? here.flatMap(({ item }) => item.row.items) : items)
            const Icon = LOCATION_ICON[location]
            const titleId = `packs-${location}`
            return (
              <Fold
                key={location}
                out={sectionLeaving}
                enter={here.every((row) => row.enter)}
                onGone={() => leaving.done(...here.map((row) => row.key))}
                outClassName="-mb-4"
              >
                <section aria-labelledby={titleId} className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 pr-3.5 pl-1">
                    {!single && <Icon className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />}
                    <h2 id={titleId} className="min-w-0 flex-1 text-section">
                      {single ? 'Envase' : LOCATION_LABEL[location]}
                    </h2>
                    {here.length > 1 && (
                      <span className="text-body font-[650] tabular-nums text-muted-foreground">
                        <SwapContent swapKey={sum}>{sum}</SwapContent>
                      </span>
                    )}
                  </div>
                  <ul className="rounded-card bg-card shadow-recipiente dark:ring-1 dark:ring-border">
                    {here.map(({ key, item, leaving: rowLeaving, enter }) => (
                      <PackCard
                        key={key}
                        row={item.row}
                        food={food}
                        name={food.name}
                        amount={foodAmount(item.group, food, item.row.items)}
                        today={today}
                        householdId={householdId}
                        busy={busy.has(item.row.key)}
                        finish={(action, done, run, onUndo) => {
                          // Solo lo que quita (lleva «Deshacer»); deshacer no vuelve a marcar la fila.
                          if (onUndo) {
                            leaving.touch(key, item)
                            setExpanded(openRow)
                          }
                          return finish(action, done, run, onUndo)
                        }}
                        reload={reload}
                        leaving={rowLeaving}
                        withSection={sectionLeaving}
                        enter={enter}
                        onGone={() => {
                          leaving.done(key)
                          if (openRow === key) setExpanded(null)
                        }}
                        toggle={
                          single ? undefined : { expanded: openRow === key, onToggle: () => setExpanded(openRow === key ? null : key) }
                        }
                      />
                    ))}
                  </ul>
                </section>
              </Fold>
            )
          })}
        {shownGroup && (
          <Button asChild variant="outline">
            <Link to={addPath}>
              <Plus strokeWidth={1.9} aria-hidden />
              Añadir al stock
            </Link>
          </Button>
        )}
        <div className="flex flex-col gap-1 empty:hidden">
          {householdId && !food.household && (
            <UseInsteadOf
              key={food.id}
              householdId={householdId}
              food={food}
              choices={[...data.foods.values()].filter((candidate) => !candidate.household)}
              onDone={async (text) => {
                const reloaded = await reload()
                tell(reloaded ? text : RELOAD_FAILED, !reloaded)
              }}
            />
          )}
          {group && (
            <ConfirmFinish
              label="No queda nada"
              variant="ghost"
              question="¿Seguro que no queda nada?"
              detail={`${emptyDetail(foodAmountText(group, food), group.locations)} No se puede deshacer.`}
              busy={busy.has(EMPTY_KEY)}
              onConfirm={empty}
              className="min-h-11 self-start text-muted-foreground"
              panelClassName="bg-secondary"
            />
          )}
          {!group && byPresence && present && (
            <Button type="button" variant="ghost" className="self-start text-muted-foreground" disabled={busy.has(EMPTY_KEY)} onClick={empty}>
              <PackageX strokeWidth={1.9} aria-hidden />
              No queda nada
            </Button>
          )}
        </div>
      </div>
      <FinishNoticeBar ref={noticeRef} notice={notice} onDismiss={clear} />
    </>
  )
}

import { PackageOpen, PackageX, Pencil, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { ConfirmFinish } from '@/components/ConfirmFinish'
import { FloatingNotice } from '@/components/FloatingNotice'
import { backFrom, useBackTarget } from '@/components/useBackTarget'
import { StockFoodSkeleton } from '@/components/screenSkeletons'
import { ProductThumb } from '@/components/ProductThumb'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import { todayISO } from '@/lib/dates'
import { isLooseFood } from '@/lib/foodPack'
import { setFoodPresence } from '@/lib/foodPresence'
import type { Food } from '@/lib/foods'
import { mealText } from '@/lib/packDraft'
import { closeStock, moveStock, moveStockRefrozen, openStock, spendStockItem, type StockItem } from '@/lib/stock'
import { usedNotice, type UsedUnit } from '@/lib/stockUse'
import { asksIfThawed } from '@/lib/thawYield'
import { groupByFood } from '@/lib/stockView'
import { ROUTES, foodPath, newStockPath, stockItemPath, stockLocationPath } from '@/routes/paths'
import { TEXT_LINK } from '../today/textLink'
import { PlanLoadError } from '../plan/PlanLoadError'
import { emptyFoodRequest, finishItemRequest, lotLeft } from './finishItem'
import { foodAmount, foodAmountText, isUrgent } from './foodAmount'
import { FoodTotal } from './FoodTotal'
import { FoodUsesFold } from './FoodUsesFold'
import { FOOD_LOCATION_ORDER, LOCATION_ICON, fromText, whereText } from './locationView'
import { OpenedDays } from './OpenedDays'
import { PackItem } from './PackItem'
import { RefreezeQuestion } from './RefreezeQuestion'
import { UseInsteadOf } from './UseInsteadOf'
import { UsePackForm } from './UsePackForm'
import { useFoodUses } from './useFoodUses'
import { RELOAD_FAILED, useFinish } from './useFinish'
import { daysOpenOf, useOpenedDays } from './useOpenedDays'
import { useStockData } from './useStockData'

const FOOD_PHOTO_SIZE = 56
// Clave de «No queda nada» en `useFinish`: no es la de ningún envase.
const EMPTY_KEY = 'empty'
const MOVE_OPTIONS = FOOD_LOCATION_ORDER.map((value) => ({ value, label: LOCATION_LABEL[value] }))
const isLocation = (value: string | null): value is StorageLocation => value !== null && value in LOCATION_LABEL
// Lo abierto primero y, los paquetes de la carnicería, por número.
const byState = (a: StockItem, b: StockItem) =>
  Number(b.openedOn !== null) - Number(a.openedOn !== null) || (a.pack?.no ?? 0) - (b.pack?.no ?? 0)

// Cómo se llama cada envase en su fila.
function packName(item: StockItem, food: Food): { name: string; cut: string | null } {
  const { pack } = item
  if (pack) {
    // Sin comida, la etiqueta que se le puso viaja como corte.
    const meal = pack.meal && pack.mealDate ? mealText({ meal: pack.meal, mealDate: pack.mealDate }) : null
    const label = meal ?? pack.cut
    return { name: label ? `Paquete ${pack.no} · ${label}` : `Paquete ${pack.no}`, cut: meal ? pack.cut : null }
  }
  if (item.openedOn !== null) return { name: 'Envase abierto', cut: null }
  if (item.refrozen && item.location === 'freezer') return { name: 'Recongelado', cut: null }
  return { name: lotLeft(item, food) === null ? 'Cerrado' : 'Cerrados', cut: null }
}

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
  const openedDays = useOpenedDays(householdId, data?.foods.get(foodId)?.name ?? '', reload, tell)
  const noticeRef = useRef<HTMLDivElement>(null)
  // Envase que va de la nevera al congelador y espera saber si se descongeló del todo (mejora 88).
  const [refreezing, setRefreezing] = useState<string | null>(null)
  // Envase desplegado. Sin tocar nada (undefined), el primero abierto; null = todos recogidos.
  const [expanded, setExpanded] = useState<string | null | undefined>(undefined)
  // El envase acabado desaparece con su botón enfocado: el foco pasa al aviso en lugar de perderse.
  useEffect(() => {
    if (notice && document.activeElement === document.body) noticeRef.current?.focus({ preventScroll: true })
  }, [notice])

  const back = <BackLink to={target.to} label={target.label} />
  if (!data) return <>{back}{loadError ? <PlanLoadError message={loadError} onRetry={() => void reload()} /> : <StockFoodSkeleton />}</>

  const food = data.foods.get(foodId)
  if (!food) return <>{back}<p className="text-body text-muted-foreground">Este alimento ya no existe.</p></>

  const [group] = groupByFood(
    data.items.filter((item) => item.foodId === foodId),
    data.foods,
  )
  const rows = (group?.items ?? []).toSorted(byState)
  const byPack = food.stockMode === 'by_pack'
  const weighed = food.stockMode === 'weighed'
  // «Hay / no hay» no tiene envases: se dice si hay, no que no queda.
  const byPresence = food.stockMode === 'presence'
  const present = data.presence.get(foodId)?.inStock === true
  const single = rows.length === 1
  const openRow = expanded === undefined ? (rows.find((item) => item.openedOn !== null)?.id ?? null) : expanded
  // Desde la ficha del envase se vuelve aquí.
  const backHere = backFrom(`${here.pathname}${here.search}`, food.name)

  // `thawed`: respuesta a la pregunta del recongelado; sin ella, si toca preguntar, no se mueve nada.
  const move = (item: StockItem, to: StorageLocation, thawed?: boolean) => {
    if (!householdId) return
    if (thawed === undefined && asksIfThawed(item, food, to)) return setRefreezing(item.id)
    setRefreezing(null)
    const from = item.location
    // Deshacer quita también la marca.
    const request = (target: StorageLocation, mark: boolean) => async () => {
      const { error } = thawed
        ? await moveStockRefrozen(householdId, item.id, target, mark)
        : await moveStock(householdId, item.id, target)
      return error ? { data: null, error } : { data: null, error: null }
    }
    void finish(
      item.id,
      `${food.name}: ahora en ${LOCATION_LABEL[to].toLowerCase()}.`,
      request(to, true),
      () => void finish(item.id, `${food.name}: vuelve a ${LOCATION_LABEL[from].toLowerCase()}.`, request(from, false)),
    )
  }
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
        ? () => void finish(EMPTY_KEY, `${food.name}: vuelve a estar en casa.`, () => setFoodPresence(householdId, foodId, true))
        : undefined,
    )
  }
  const open = (item: StockItem) => {
    if (!householdId) return
    void finish(item.id, `${food.name}: marcado abierto.`, async () => {
      const { error } = await openStock(householdId, item.id)
      return error ? { data: null, error } : { data: null, error: null }
    })
  }
  const close = (item: StockItem) => {
    if (!householdId) return
    void finish(item.id, `${food.name}: marcado como cerrado.`, () => closeStock(householdId, item.id))
  }
  const use = (item: StockItem, grams: number, unit: UsedUnit) => {
    if (!householdId) return Promise.resolve(false)
    // Se queda desplegado aunque al usarlo cambie cuál es el primer abierto.
    setExpanded(item.id)
    let taken = 0
    return finish(
      item.id,
      () => usedNotice(food.name, taken, grams, unit, item.quantity - taken),
      async () => {
        const result = await spendStockItem(householdId, item.id, grams)
        if (result.error) return { data: null, error: result.error }
        taken = result.data
        return { data: null, error: null }
      },
    )
  }

  const renderPack = (item: StockItem) => {
    const { name, cut } = packName(item, food)
    const saving = openedDays.pending[item.id] !== undefined
    const working = busy.has(item.id) || saving
    const toggles = weighed && !single
    const link = { to: stockItemPath(item.id), state: backHere }
    const detailsId = `pack-${item.id}`
    const left = lotLeft(item, food)
    const finishText = left === null ? 'Se acabó' : 'Se acabó uno'
    const days = item.openedOn !== null && (
      <OpenedDays
        days={openedDays.pending[item.id] ?? daysOpenOf(item.openedOn)}
        busy={busy.has(item.id)}
        saving={saving}
        onChange={(next) => {
          setExpanded(item.id)
          openedDays.change(item, next)
        }}
        onClose={() => close(item)}
      />
    )
    const hasPanel = weighed || byPack || single || item.openedOn !== null
    return (
      <PackItem
        key={item.id}
        name={name}
        cut={cut}
        amount={foodAmount(group, food, [item])}
        urgent={isUrgent(item, food, today)}
        detailsId={detailsId}
        link={toggles ? undefined : link}
        toggle={
          toggles ? { expanded: openRow === item.id, onToggle: () => setExpanded(openRow === item.id ? null : item.id) } : undefined
        }
      >
        {hasPanel && (
          <>
            {weighed && <UsePackForm food={food} busy={working} onUse={(grams, unit) => use(item, grams, unit)} />}
            {days}
            {byPack && householdId && (
              <ConfirmFinish
                label={finishText}
                ariaLabel={`${finishText}: ${food.name}, ${LOCATION_LABEL[item.location].toLowerCase()}`}
                ariaDescribedBy={detailsId}
                variant="ghost"
                question={left === null ? '¿Seguro que se acabó?' : `¿Se acabó uno? Quedarán ${left}.`}
                detail="No se puede deshacer."
                busy={working}
                onConfirm={() => {
                  const { done, action } = finishItemRequest(householdId, item, food, food.name)
                  void finish(item.id, done, action)
                }}
                className="min-h-11 self-end"
                panelClassName="bg-secondary"
              />
            )}
            {single && (
              <div className="flex flex-col gap-3 border-t border-border pt-3">
                <Segmented
                  label="Mover a"
                  showLabel
                  options={MOVE_OPTIONS}
                  value={item.location}
                  onChange={(to) => !working && to !== item.location && move(item, to)}
                />
                {refreezing === item.id && (
                  <RefreezeQuestion busy={working} onAnswer={(thawed) => move(item, 'freezer', thawed)} onCancel={() => setRefreezing(null)} />
                )}
                {item.openedOn === null && !isLooseFood(food) && (
                  <Button type="button" variant="outline" disabled={working} onClick={() => open(item)}>
                    <PackageOpen strokeWidth={1.9} aria-hidden />
                    Marcar abierto
                  </Button>
                )}
              </div>
            )}
            {toggles && (
              <Link to={link.to} state={link.state} className={`${TEXT_LINK} self-start text-muted-foreground`}>
                Corregir o desechar
              </Link>
            )}
          </>
        )}
      </PackItem>
    )
  }

  const nothing = !group && !byPresence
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
            {group && <Whereabouts locations={group.locations} />}
          </div>
          {/* La ficha (cómo se gasta, cuánto dura abierto, paquete) sin pasar por Más; al volver, aquí. */}
          <Button asChild variant="outline" size="icon">
            <Link to={foodPath(food.id)} state={backHere} aria-label="Editar alimento">
              <Pencil strokeWidth={1.9} aria-hidden />
            </Link>
          </Button>
        </header>
        {loadError && <PlanLoadError message={loadError} onRetry={() => void reload()} />}
        {group && (
          <FoodTotal group={group} food={food} today={today}>
            {uses}
          </FoodTotal>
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
        {!group && byPresence && (
          <Card className="overflow-hidden">
            <p>{present ? 'Hay en casa.' : 'No hay en casa.'}</p>
            {uses}
          </Card>
        )}
        {group &&
          group.locations.map((location) => {
            const items = rows.filter((item) => item.location === location)
            const Icon = LOCATION_ICON[location]
            const titleId = `packs-${location}`
            return (
              <section key={location} aria-labelledby={titleId} className="flex flex-col gap-2">
                <div className="flex items-center gap-2 pr-3.5 pl-1">
                  {!single && <Icon className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />}
                  <h2 id={titleId} className="min-w-0 flex-1 text-section">
                    {single ? 'Envase' : LOCATION_LABEL[location]}
                  </h2>
                  {items.length > 1 && (
                    <span className="text-body font-[650] tabular-nums text-muted-foreground">{foodAmountText(group, food, items)}</span>
                  )}
                </div>
                <ul className="rounded-card bg-card shadow-recipiente dark:ring-1 dark:ring-border">{items.map(renderPack)}</ul>
              </section>
            )
          })}
        {group && (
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
      <FloatingNotice ref={noticeRef} message={notice && !notice.failed ? notice.text : null} onUndo={notice?.onUndo} onDismiss={clear}>
        {notice?.failed && (
          <p role="alert" className="rounded-card bg-card p-3 text-body text-destructive shadow-flotante dark:ring-1 dark:ring-border">
            {notice.text}
          </p>
        )}
      </FloatingNotice>
    </>
  )
}

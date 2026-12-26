import { PackageX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { ConfirmFinish } from '@/components/ConfirmFinish'
import { FloatingNotice } from '@/components/FloatingNotice'
import { backFrom, useBackTarget } from '@/components/useBackTarget'
import { StockFoodSkeleton } from '@/components/screenSkeletons'
import { ProductThumb } from '@/components/ProductThumb'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import { todayISO } from '@/lib/dates'
import { isLooseFood } from '@/lib/foodPack'
import { setFoodPresence } from '@/lib/foodPresence'
import { moveStock, moveStockRefrozen, openStock, type StockItem } from '@/lib/stock'
import { asksIfThawed } from '@/lib/thawYield'
import { groupByFood, stockQuantityText } from '@/lib/stockView'
import { packCountText } from '@/lib/stockPacks'
import { ROUTES, foodPath, newStockPath, stockLocationPath } from '@/routes/paths'
import { cn } from '@/lib/utils'
import { TEXT_LINK } from '../today/textLink'
import { PlanLoadError } from '../plan/PlanLoadError'
import { emptyFoodRequest, finishItemRequest, lotLeft } from './finishItem'
import { FoodTotal } from './FoodTotal'
import { IN_LOCATION, LOCATION_ICON } from './locationView'
import { RefreezeQuestion } from './RefreezeQuestion'
import { SinglePackActions } from './SinglePackActions'
import { StockRow } from './StockRow'
import { UseFoodForm } from './UseFoodForm'
import { UseInsteadOf } from './UseInsteadOf'
import { RELOAD_FAILED, useFinish } from './useFinish'
import { useStockData } from './useStockData'

const FOOD_PHOTO_SIZE = 56
// Clave de «No queda nada» en `useFinish`: no es la de ningún envase.
const EMPTY_KEY = 'empty'
const LOCATION_ORDER: StorageLocation[] = ['fridge', 'pantry', 'freezer']
const isLocation = (value: string | null): value is StorageLocation => value !== null && value in LOCATION_LABEL

// Nombre en una sola línea con elipsis; un toque lo despliega entero (en móvil no hay hover) y otro lo recoge.
function FoodTitle({ name }: { name: string }) {
  const [open, setOpen] = useState(false)
  return (
    <h1 className="text-title">
      <button
        type="button"
        title={name}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'block w-full min-h-11 rounded-control pt-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
          open ? 'break-words' : 'truncate',
        )}
      >
        {name}
      </button>
    </h1>
  )
}

// Bajo el nombre: el sitio si todo está en el mismo; si no, «En casa» y abajo un panel por sitio.
function Whereabouts({ only }: { only: StorageLocation | null }) {
  const Icon = only && LOCATION_ICON[only]
  return (
    <p className="flex items-center gap-1.5 text-label text-muted-foreground">
      {Icon && <Icon className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />}
      {only ? IN_LOCATION[only] : 'En casa'}
    </p>
  )
}

// Ficha de un alimento del stock: el total y dónde está, y un recipiente por envase (que lleva a su ficha).
export function StockFoodPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const { foodId = '' } = useParams()
  const [params] = useSearchParams()
  const here = useLocation()
  const from = params.get('sitio')
  const target = useBackTarget({ to: isLocation(from) ? stockLocationPath(from) : ROUTES.stock, label: 'Stock' })
  const { data, loadError, reload } = useStockData(householdId)
  const { busy, notice, finish, tell, clear } = useFinish(reload)
  const noticeRef = useRef<HTMLDivElement>(null)
  // Envase que va de la nevera al congelador y espera saber si se descongeló del todo (mejora 88).
  const [refreezing, setRefreezing] = useState<string | null>(null)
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
  const today = todayISO()
  const rows = (group?.items ?? []).toSorted(
    (a, b) =>
      Number(b.openedOn !== null) - Number(a.openedOn !== null) ||
      LOCATION_ORDER.indexOf(a.location) - LOCATION_ORDER.indexOf(b.location),
  )
  const onlyLocation = group?.locations.length === 1 ? group.locations[0] : null
  const byPack = food.stockMode === 'by_pack'
  // «Hay / no hay» no tiene envases: se dice si hay, no que no queda.
  const byPresence = food.stockMode === 'presence'
  const present = data.presence.get(foodId)?.inStock === true
  const single = rows.length === 1 ? rows[0] : null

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

  return (
    <>
      {back}
      <Card className="mb-4">
        <header className="flex items-center gap-3">
          <ProductThumb url={food.mercadonaProduct?.thumbnailUrl ?? null} size={FOOD_PHOTO_SIZE} fallback="icon" />
          <div className="flex min-w-0 flex-1 flex-col">
            <FoodTitle name={food.name} />
            {group && <Whereabouts only={onlyLocation} />}
          </div>
        </header>
        {group ? (
          <FoodTotal group={group} today={today} />
        ) : (
          <p className="text-body text-muted-foreground">
            {byPresence ? (present ? 'Hay en casa.' : 'No hay en casa.') : 'Ya no queda en casa.'}
          </p>
        )}
        {group && (
          <ConfirmFinish
            label="No queda nada"
            variant="outline"
            question="¿Seguro que no queda nada?"
            detail={`${rows.length === 1 ? 'Se vacía el envase' : `Se vacían los ${rows.length} envases`}. No se puede deshacer.`}
            busy={busy.has(EMPTY_KEY)}
            onConfirm={empty}
            className="min-h-11"
            panelClassName="bg-secondary"
          />
        )}
        {!group && byPresence && present && (
          <Button type="button" variant="outline" className="min-h-11" disabled={busy.has(EMPTY_KEY)} onClick={empty}>
            <PackageX strokeWidth={1.9} aria-hidden />
            No queda nada
          </Button>
        )}
        {/* La ficha (cómo se gasta, cuánto dura abierto, paquete) sin pasar por Más; al volver, aquí. */}
        <Link to={foodPath(food.id)} state={backFrom(`${here.pathname}${here.search}`, food.name)} className={cn(TEXT_LINK, 'self-start')}>
          Editar alimento
        </Link>
      </Card>
      {loadError && <PlanLoadError message={loadError} onRetry={() => void reload()} />}
      {group && householdId && food.stockMode === 'weighed' && (
        <div className="pb-4">
          <UseFoodForm
            key={food.id}
            householdId={householdId}
            food={food}
            onDone={async (text) => {
              const reloaded = await reload()
              tell(reloaded ? text : RELOAD_FAILED, !reloaded)
            }}
          />
        </div>
      )}
      <div className="flex flex-col gap-2">
        {rows.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-section">Envases</h2>
            <ul className="flex flex-col gap-2">
              {rows.map((item) => (
                <StockRow
                  key={item.id}
                  item={item}
                  // Con un solo sitio, repetirlo en cada fila no dice nada: se dice cómo está el envase.
                  name={onlyLocation ? (item.openedOn === null ? 'Cerrado' : null) : LOCATION_LABEL[item.location]}
                  finishName={`${food.name}, ${LOCATION_LABEL[item.location].toLowerCase()}`}
                  quantity={packCountText(item, food) ?? stockQuantityText(item, food)}
                  today={today}
                  openDays={food.openDays}
                  byEye={byPack}
                  onFinish={
                    byPack && householdId
                      ? () => {
                          const { done, action } = finishItemRequest(householdId, item, food, food.name)
                          void finish(item.id, done, action)
                        }
                      : undefined
                  }
                  lotLeft={lotLeft(item, food)}
                  finishing={busy.has(item.id)}
                />
              ))}
            </ul>
          </section>
        )}
        {single && householdId && (
          <SinglePackActions item={single} canOpen={!isLooseFood(food)} busy={busy.has(single.id)} onMove={(to) => move(single, to)} onOpen={() => open(single)} />
        )}
        {single && refreezing === single.id && (
          <RefreezeQuestion
            busy={busy.has(single.id)}
            onAnswer={(thawed) => move(single, 'freezer', thawed)}
            onCancel={() => setRefreezing(null)}
          />
        )}
        {!byPresence && (
          <Link
            to={newStockPath(food.id)}
            className="inline-flex min-h-11 items-center self-start rounded-control text-body font-[650] underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          >
            Añadir al stock
          </Link>
        )}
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

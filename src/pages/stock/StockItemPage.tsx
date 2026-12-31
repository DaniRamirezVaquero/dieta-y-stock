import { Package, PackageOpen, Snowflake, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { Field } from '@/components/Field'
import { AmountWithUnit } from '@/components/AmountWithUnit'
import { StockItemSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LOCATION_LABEL, options, type StorageLocation } from '@/lib/catalogLabels'
import { addDays, daysBetween, formatDayRecent, todayISO } from '@/lib/dates'
import { parseAmount } from '@/lib/fractions'
import { amountFieldText, convertText, foodAmountUnits, GRAMS_UNIT, unitNamed, SERVINGS_UNIT, type AmountUnit } from '@/lib/amountUnits'
import type { Result } from '@/lib/result'
import { keepStockScraps } from '@/lib/stockScraps'
import { isLooseFood } from '@/lib/foodPack'
import { clearStockThawed, closeStock, moveStock, moveStockPart, moveStockRefrozen, openStock, setStockOpenedOn, setStockQuantity, type StockItem } from '@/lib/stock'
import { partSetup } from '@/lib/stockPart'
import { asksIfThawed, moveWarning, type MoveWarning } from '@/lib/thawYield'
import { exactUnit, isStarted, stockQuantityText } from '@/lib/stockView'
import { stockFoodPath, stockItemPath, stockLocationPath, ROUTES } from '@/routes/paths'
import { PlanLoadError } from '../plan/PlanLoadError'
import { MovePart } from './MovePart'
import { MoveConfirm } from './MoveConfirm'
import { OpenedBadge } from './OpenedBadge'
import { RefreezeQuestion } from './RefreezeQuestion'
import { stockItemName, useStockData, type StockData } from './useStockData'

const LOCATION_OPTIONS = options(LOCATION_LABEL)
const MAX_GRAMS = 100000
const MAX_SERVINGS = 100
const GRAM_DECIMALS = 100
const MAX_DAYS_OPEN = 3650
const FOOD_VIEW = stockFoodPath('')

type Action = 'move' | 'part' | 'open' | 'close' | 'days' | 'thawed' | 'quantity' | 'discard'
type Failed = { action: Action; message: string }

type PanelProps = {
  item: StockItem
  data: StockData
  householdId: string
  reload: () => Promise<boolean>
}

// Las unidades del campo y con cuál se abre: la de la lista (ración de huevo, lata…) si son unidades exactas; si no, gramos.
function quantityUnits(item: StockItem, data: StockData): { units: AmountUnit[]; initial: AmountUnit } {
  if (item.dishId !== null) return { units: [SERVINGS_UNIT], initial: SERVINGS_UNIT }
  const food = item.foodId === null ? undefined : data.foods.get(item.foodId)
  const units = foodAmountUnits(food)
  return { units, initial: unitNamed(units, exactUnit(item, food)?.name) }
}

// null = no vale; si no, la cantidad en gramos (o raciones) lista para guardar.
function parseQuantity(text: string, item: StockItem, gramsPerUnit: number): number | null {
  // En unidades se admiten fracciones («½», «1 1/2»); en gramos, decimales.
  const typed = parseAmount(text)
  if (typed === null) return null
  if (item.dishId !== null) return Number.isInteger(typed) && typed <= MAX_SERVINGS ? typed : null
  const grams = Math.round(typed * gramsPerUnit * GRAM_DECIMALS) / GRAM_DECIMALS
  return grams <= MAX_GRAMS ? grams : null
}

function StockActions({ item, data, householdId, reload }: PanelProps) {
  const navigate = useNavigate()
  const { state } = useLocation()
  // Quien llegó desde la ficha del alimento vuelve a ella al quedarse el envase a 0.
  const back = (state as { back?: { to: string } } | null)?.back?.to
  const emptiedTo = back?.startsWith(FOOD_VIEW) ? back : stockLocationPath(item.location)
  const initialDays = item.openedOn === null ? '' : String(Math.max(0, daysBetween(item.openedOn, todayISO())))
  const [days, setDays] = useState(initialDays)
  const name = stockItemName(item, data)
  const { units, initial } = quantityUnits(item, data)
  const [unitKey, setUnitKey] = useState(initial.key)
  const unit = units.find((candidate) => candidate.key === unitKey) ?? GRAMS_UNIT
  const setup = partSetup(item, item.foodId === null ? undefined : data.foods.get(item.foodId))
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<Failed | null>(null)
  const [initialAmount] = useState(() => amountFieldText(item.quantity / initial.grams, initial))
  const [amount, setAmount] = useState(initialAmount)
  // Sin escribir nada no se guarda: cambiar de unidad no puede mover los gramos por redondeo.
  const [typed, setTyped] = useState(false)
  const [asking, setAsking] = useState(false)
  const errorOf = (action: Action) =>
    failed?.action === action ? (
      <p role="alert" className="text-body text-destructive">
        {failed.message}
      </p>
    ) : null

  // Una acción a la vez: guarda y, si sale bien, sigue con `then`. Si `then` navega (devuelve true) no se
  // recarga: la pantalla de destino carga lo suyo y esta no llega a enseñar «Ya no está en el stock».
  async function run<T>(action: Action, request: () => Promise<Result<T>>, then?: (value: T) => boolean) {
    setBusy(true)
    setFailed(null)
    const { data: value, error } = await request()
    if (error) {
      setFailed({ action, message: error.message })
      setBusy(false)
      return
    }
    if (then?.(value as T)) return
    await reload()
    setBusy(false)
  }

  const food = item.foodId === null ? undefined : data.foods.get(item.foodId)
  // Movimiento parado a la espera de saber si se descongeló del todo (mejora 88); sin `grams`, el envase entero.
  const [refreezing, setRefreezing] = useState<{ grams?: number } | null>(null)
  // Movimiento a un sitio que no le conviene, parado hasta que se confirme (#313).
  const [warned, setWarned] = useState<{ warning: MoveWarning; to: StorageLocation; grams?: number; keep?: boolean } | null>(null)
  const runMove = (to: StorageLocation, grams?: number, keep?: boolean) => {
    setRefreezing(null)
    setWarned(null)
    void run<unknown>(grams === undefined ? 'move' : 'part', async () => {
      if (grams === undefined) return moveStock(householdId, item.id, to)
      const moved = await moveStockPart(householdId, item.id, grams, to)
      // Si no se puede recordar, se preguntará en «Pendientes»: el movimiento ya está hecho.
      if (keep && !moved.error) await keepStockScraps(householdId, [item.id])
      return moved
    })
  }
  const requestMove = (to: StorageLocation, grams?: number, keep?: boolean) => {
    // La pregunta del glaseado ya dice que se vuelve a congelar: no se pregunta dos veces.
    if (asksIfThawed(item, food, to)) {
      setWarned(null)
      return setRefreezing({ grams })
    }
    const warning = moveWarning(item, food, to)
    if (!warning) return runMove(to, grams, keep)
    setRefreezing(null)
    setWarned({ warning, to, grams, keep })
  }
  const move = (to: StorageLocation) => {
    if (!busy && to !== item.location) requestMove(to)
  }
  const movePart = (grams: number, to: StorageLocation, keep?: boolean) => requestMove(to, grams, keep)
  const refreeze = (thawed: boolean) => {
    if (!refreezing) return
    const { grams } = refreezing
    setRefreezing(null)
    void run<unknown>(grams === undefined ? 'move' : 'part', () => {
      if (thawed) return moveStockRefrozen(householdId, item.id, 'freezer', true, grams)
      return grams === undefined ? moveStock(householdId, item.id, 'freezer') : moveStockPart(householdId, item.id, grams, 'freezer')
    })
  }
  const open = () =>
    void run(
      'open',
      () => openStock(householdId, item.id),
      (openedId) => {
        // Se ha separado un envase del lote: lo abierto es otro envase.
        if (openedId === item.id) return false
        // Esta pantalla sigue montada en la ruta nueva: hay que traer el envase nuevo antes de ir a él.
        void reload().then(() => navigate(stockItemPath(openedId), { replace: true, state }))
        return true
      },
    )
  const close = () => void run('close', () => closeStock(householdId, item.id))
  const saveDays = (event: React.FormEvent) => {
    event.preventDefault()
    const typedDays = days.trim()
    if (typedDays === initialDays) return setFailed(null)
    const count = /^\d+$/.test(typedDays) ? Number(typedDays) : null
    if (count === null || count > MAX_DAYS_OPEN) {
      return setFailed({ action: 'days', message: 'Pon los días en número, 0 si lo abriste hoy.' })
    }
    void run('days', () => setStockOpenedOn(householdId, item.id, addDays(todayISO(), -count)))
  }
  const changeUnit = (key: string) => {
    const next = units.find((candidate) => candidate.key === key)
    if (!next) return
    setUnitKey(key)
    setAmount(typed ? convertText(amount, unit, next) : amountFieldText(item.quantity / next.grams, next))
    setFailed(null)
  }
  const saveQuantity = (event: React.FormEvent) => {
    event.preventDefault()
    const quantity = parseQuantity(amount, item, unit.grams)
    if (!typed || (unit.key === initial.key && amount.trim() === initialAmount) || quantity === item.quantity) {
      setFailed(null)
      return
    }
    if (quantity === null) {
      setFailed({
        action: 'quantity',
        message:
          item.dishId !== null ? `Las raciones van de 0 a ${MAX_SERVINGS}, enteras.` : 'Pon una cantidad válida.',
      })
      return
    }
    void run(
      'quantity',
      () => setStockQuantity(householdId, item.id, quantity, 'adjust'),
      () => {
        if (quantity > 0) return false
        navigate(emptiedTo)
        return true
      },
    )
  }
  const discard = () =>
    void run(
      'discard',
      () => setStockQuantity(householdId, item.id, 0, 'discard'),
      () => {
        navigate(emptiedTo)
        return true
      },
    )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Segmented label="Mover a" showLabel options={LOCATION_OPTIONS} value={item.location} onChange={move} />
        {errorOf('move')}
        {setup && <MovePart item={item} setup={setup} food={food} busy={busy} onMove={movePart} />}
        {errorOf('part')}
        {refreezing && <RefreezeQuestion busy={busy} onAnswer={refreeze} onCancel={() => setRefreezing(null)} />}
        {warned && (
          <MoveConfirm
            warning={warned.warning}
            busy={busy}
            onConfirm={() => runMove(warned.to, warned.grams, warned.keep)}
            onCancel={() => setWarned(null)}
          />
        )}
      </div>

      {item.foodId !== null && item.openedOn === null && !isLooseFood(food) && (
        <div className="flex flex-col gap-1.5">
          <Button type="button" variant="outline" disabled={busy} onClick={open}>
            <PackageOpen strokeWidth={1.9} aria-hidden />
            Marcar abierto
          </Button>
          {errorOf('open')}
        </div>
      )}

      {item.foodId !== null && item.openedOn !== null && (
        <div className="flex flex-col gap-1.5">
          <form onSubmit={saveDays} className="flex items-end gap-2" noValidate>
            <Field
              className="min-w-0 flex-1"
              label="Días que lleva abierto"
              inputMode="numeric"
              autoComplete="off"
              value={days}
              disabled={busy}
              onFocus={(event) => event.target.select()}
              onChange={(event) => {
                setDays(event.target.value)
                setFailed(null)
              }}
            />
            {/* Nombre propio: en la ficha hay otro «Guardar», el de la cantidad. */}
            <Button type="submit" disabled={busy} aria-label="Guardar los días">
              Guardar
            </Button>
          </form>
          {errorOf('days')}
          <Button type="button" variant="outline" disabled={busy} onClick={close}>
            <Package strokeWidth={1.9} aria-hidden />
            Está cerrado
          </Button>
          <p className="text-label font-normal text-muted-foreground">Por si se marcó abierto por error.</p>
          {errorOf('close')}
        </div>
      )}

      {item.thawedOn && (
        <div className="flex flex-col gap-1.5">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void run('thawed', () => clearStockThawed(householdId, item.id))}
          >
            <Snowflake strokeWidth={1.9} aria-hidden />
            No está descongelado
          </Button>
          <p className="text-label font-normal text-muted-foreground">Por si no venía del congelador.</p>
          {errorOf('thawed')}
        </div>
      )}

      <form onSubmit={saveQuantity} className="flex flex-col gap-1.5" noValidate>
        <div className={units.length > 1 ? 'flex flex-col gap-2' : 'flex items-end gap-2'}>
          <AmountWithUnit
            label="Cantidad que queda"
            value={amount}
            unit={unit}
            units={units}
            errorId={failed?.action === 'quantity' ? 'stock-quantity-error' : undefined}
            disabled={busy}
            onUnitChange={changeUnit}
            onChange={(value) => {
              setAmount(value)
              setTyped(true)
            }}
          />
          <Button type="submit" disabled={busy}>
            Guardar
          </Button>
        </div>
        {failed?.action === 'quantity' && (
          <p id="stock-quantity-error" role="alert" className="text-body text-destructive">
            {failed.message}
          </p>
        )}
      </form>

      {asking ? (
        <div className="mt-3 flex flex-col gap-2 rounded-inner bg-secondary p-2.5">
          <p className="text-body">¿Desechar todo lo que queda de {name}? Contará como comida tirada.</p>
          <div className="flex gap-2">
            <Button type="button" variant="destructive" disabled={busy} onClick={discard} className="flex-1">
              {busy ? 'Desechando…' : 'Desechar'}
            </Button>
            <Button type="button" variant="outline" onClick={() => setAsking(false)}>
              Cancelar
            </Button>
          </div>
          {errorOf('discard')}
        </div>
      ) : (
        <Button
          type="button"
          variant="ghost"
          className="mt-3 text-destructive hover:text-destructive"
          onClick={() => setAsking(true)}
        >
          <Trash2 strokeWidth={1.9} aria-hidden />
          Desechar
        </Button>
      )}
    </div>
  )
}

export function StockItemPage() {
  // Quien llega desde un aviso de una comida vuelve a ella y no a la lista.
  const origin = (useLocation().state as { back?: { to: string; label: string } } | null)?.back
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const { itemId = '' } = useParams()
  const { data, loadError, reload } = useStockData(householdId)
  const retry = () => void reload()

  if (!data) {
    return (
      <>
        <BackLink to={ROUTES.stock} label="Stock" />
        {loadError ? <PlanLoadError message={loadError} onRetry={retry} /> : <StockItemSkeleton />}
      </>
    )
  }

  const item = data.items.find((candidate) => candidate.id === itemId)
  if (!item || !householdId) {
    return (
      <>
        <BackLink to={ROUTES.stock} label="Stock" />
        <p className="text-body text-muted-foreground">Ya no está en el stock.</p>
      </>
    )
  }

  const today = todayISO()
  const food = item.foodId === null ? undefined : data.foods.get(item.foodId)
  return (
    <>
      <BackLink to={origin?.to ?? stockLocationPath(item.location)} label={origin?.label ?? 'Stock'} />
      <PageHeader
        title={stockItemName(item, data)}
        subtitle={
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="tabular-nums">
              {stockQuantityText(item, food, true)} · {LOCATION_LABEL[item.location]}
            </span>
            {item.dishId !== null && <Badge>Hecho el {formatDayRecent(item.createdAt.slice(0, 10), today)}</Badge>}
            {item.refrozen && item.location === 'freezer' && <Badge>Recongelado</Badge>}
            {isStarted(item) && (
              <OpenedBadge openedOn={item.openedOn} thawedOn={item.thawedOn} openDays={food?.openDays ?? null} today={today} />
            )}
          </span>
        }
      />
      {loadError && <PlanLoadError message={loadError} onRetry={retry} />}
      <Card>
        <StockActions
          key={`${item.id}-${item.quantity}-${item.location}-${item.openedOn}-${item.thawedOn}`}
          item={item}
          data={data}
          householdId={householdId}
          reload={reload}
        />
      </Card>
    </>
  )
}

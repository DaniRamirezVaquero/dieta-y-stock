import { Snowflake } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { AmountWithUnit } from '@/components/AmountWithUnit'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { amountFieldText, convertText, foodAmountUnits, GRAMS_UNIT, SERVINGS_UNIT, unitNamed } from '@/lib/amountUnits'
import { addDays, daysBetween, todayISO } from '@/lib/dates'
import { isLooseFood } from '@/lib/foodPack'
import { parseAmount } from '@/lib/fractions'
import type { Result } from '@/lib/result'
import { clearStockThawed, closeStock, openStock, setStockOpenedOn, setStockQuantity } from '@/lib/stock'
import { isFeminine, packName, packsGrams, rowQuantity } from '@/lib/stockRows'
import { exactUnit } from '@/lib/stockView'
import { pluralizeUnit } from '@/lib/text'
import { CountStepper } from './CountStepper'
import { OpenedDays } from './OpenedDays'
import type { PanelProps } from './packActions'

const MAX_GRAMS = 100000
const MAX_SERVINGS = 100

type Props = PanelProps & {
  reload: () => Promise<boolean>
  // Se ha abierto un envase: si se separó de un lote, `openedId` es otro.
  onOpened?: (openedId: string) => void
}

// «Corregir»: lo que no cuadra con lo que hay en casa (cuánto queda, si está abierto y desde cuándo), con un solo
// «Guardar». Se guarda en serie y para en el primer fallo, diciendo qué no se ha guardado.
export function FixPanel({ row, food, name, householdId, busy, finish, reload, onOpened }: Props) {
  const [item] = row.items
  const dish = item.dishId !== null
  const several = row.count !== null && row.count > 1
  const units = dish ? [SERVINGS_UNIT] : foodAmountUnits(food)
  const initial = dish ? SERVINGS_UNIT : unitNamed(units, exactUnit(item, food)?.name)
  const has = rowQuantity(row)
  const [unitKey, setUnitKey] = useState(initial.key)
  const unit = units.find((candidate) => candidate.key === unitKey) ?? GRAMS_UNIT
  const [amount, setAmount] = useState(() => amountFieldText(has / initial.grams, initial))
  // Sin escribir nada no se guarda: cambiar de unidad no puede mover los gramos por redondeo.
  const [typed, setTyped] = useState(false)
  const [count, setCount] = useState(row.count ?? 1)
  const wasOpen = item.openedOn !== null
  const [open, setOpen] = useState(wasOpen)
  const initialDays = item.openedOn === null ? 0 : Math.max(0, daysBetween(item.openedOn, todayISO()))
  const [days, setDays] = useState(initialDays)
  const [error, setError] = useState<string | null>(null)
  const openable = !dish && !isLooseFood(food)
  const feminine = isFeminine(packName(food))

  // Lo que se pide dejar: null = sin cambios.
  const quantity = (): number | null | 'invalid' => {
    if (several) {
      if (count === row.count) return null
      return count === 0 ? 0 : packsGrams(row, count)
    }
    if (!typed) return null
    const value = parseAmount(amount)
    if (value === null) return 'invalid'
    if (dish) return Number.isInteger(value) && value <= MAX_SERVINGS ? (value === has ? null : value) : 'invalid'
    const grams = Math.round(value * unit.grams * 100) / 100
    if (grams > MAX_GRAMS) return 'invalid'
    return grams === has ? null : grams
  }

  const changeUnit = (key: string) => {
    const next = units.find((candidate) => candidate.key === key)
    if (!next) return
    setUnitKey(key)
    setAmount(typed ? convertText(amount, unit, next) : amountFieldText(has / next.grams, next))
    setError(null)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const target = quantity()
    if (target === 'invalid') {
      return setError(dish ? `Las raciones van de 1 a ${MAX_SERVINGS}, enteras.` : 'Pon una cantidad válida.')
    }
    if (target === 0) return setError(dish ? 'Para dejarlo a 0 usa «Tirar».' : 'Para dejarlo a 0 usa «Usar» o «Tirar».')
    const closing = openable && wasOpen && !open
    const opening = openable && !wasOpen && open
    const newDays = openable && open && days !== (wasOpen ? initialDays : 0)
    if (target === null && !closing && !opening && !newDays) return setError(null)
    setError(null)

    let openedId = item.id
    const steps: { what: string; run: () => Promise<{ error: { message: string } | null }> }[] = []
    if (target !== null) {
      // De una fila de varios se quita de atrás hacia delante.
      let over = has - target
      for (const each of several ? row.items.toReversed() : [item]) {
        const next = several ? Math.max(0, Math.round((each.quantity - over) * 100) / 100) : target
        over -= each.quantity - next
        if (next !== each.quantity) {
          steps.push({ what: 'la cantidad', run: () => setStockQuantity(householdId, each.id, next, 'adjust') })
        }
        // El envase que se abre tiene que seguir teniendo algo.
        if (next > 0) openedId = each.id
      }
    }
    if (closing) steps.push({ what: 'que está cerrado', run: () => closeStock(householdId, item.id) })
    if (opening) {
      steps.push({
        what: 'que está abierto',
        run: async () => {
          const result = await openStock(householdId, openedId)
          if (result.data) openedId = result.data
          return result
        },
      })
    }
    if (newDays) steps.push({ what: 'los días', run: () => setStockOpenedOn(householdId, openedId, addDays(todayISO(), -days)) })

    const save = async (): Promise<Result<null>> => {
      for (const [index, step] of steps.entries()) {
        const result = await step.run()
        if (result.error) {
          if (index > 0) await reload()
          return { data: null, error: { message: `No se ha guardado ${step.what}: ${result.error.message}` } }
        }
      }
      return { data: null, error: null }
    }
    void finish(row.key, `${name}: guardado.`, save).then((saved) => {
      if (saved && opening && openedId !== item.id) onOpened?.(openedId)
    })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      {several ? (
        <CountStepper
          label="Quedan"
          value={count}
          min={0}
          max={row.count as number}
          suffix={pluralizeUnit(count, packName(food)).replace(/^\S+ /, '')}
          disabled={busy}
          onChange={(next) => {
            setCount(next)
            setError(null)
          }}
        />
      ) : (
        <AmountWithUnit
          label="Quedan"
          value={amount}
          unit={unit}
          units={units}
          errorId={error ? `fix-${row.key}` : undefined}
          disabled={busy}
          onUnitChange={changeUnit}
          onChange={(value) => {
            setAmount(value)
            setTyped(true)
            setError(null)
          }}
        />
      )}
      {openable && (
        <Segmented
          label="Estado"
          options={[
            { value: 'closed', label: several ? (feminine ? 'Cerradas' : 'Cerrados') : 'Cerrado' },
            { value: 'open', label: several ? (feminine ? 'Una abierta' : 'Uno abierto') : 'Abierto' },
          ]}
          value={open ? 'open' : 'closed'}
          onChange={(next) => setOpen(next === 'open')}
        />
      )}
      {openable && open && <OpenedDays days={days} disabled={busy} onChange={setDays} />}
      {error && (
        <p id={`fix-${row.key}`} role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        Guardar
      </Button>
      {item.thawedOn && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void finish(row.key, `${name}: ya no consta como descongelado.`, () => clearStockThawed(householdId, item.id))}
        >
          <Snowflake strokeWidth={1.9} aria-hidden />
          No está descongelado
        </Button>
      )}
    </form>
  )
}

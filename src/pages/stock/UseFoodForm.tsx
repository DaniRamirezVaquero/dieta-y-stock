import { Minus, Plus } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { AmountWithUnit } from '@/components/AmountWithUnit'
import { Button } from '@/components/ui/button'
import type { Food } from '@/lib/foods'
import { amountFieldText, foodAmountUnits, toGrams, unitNamed } from '@/lib/amountUnits'
import { parseAmount } from '@/lib/fractions'
import { spendFoodStock } from '@/lib/stock'
import { setupForUnit, stepAmount, useSetup, usedNotice } from '@/lib/stockUse'

const MAX_GRAMS = 100000

type UseFoodFormProps = {
  householdId: string
  food: Food
  // Cuenta lo que pasó (usado, o fallo) y recarga el stock.
  onDone: (text: string, failed: boolean) => Promise<void>
}

// «Usar»: gasta de lo que hay en casa fuera del plan (primero lo abierto; el congelador, lo último), con un campo y un botón.
export function UseFoodForm({ householdId, food, onDone }: UseFoodFormProps) {
  const preferred = useSetup(food).unit
  const units = foodAmountUnits(food)
  const [unitKey, setUnitKey] = useState(() => unitNamed(units, preferred?.name).key)
  const unit = units.find((candidate) => candidate.key === unitKey) ?? units[units.length - 1]
  const setup = setupForUnit(food, unit)
  const errorId = useId()
  const [text, setText] = useState(() => amountFieldText(setup.initial, unit))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const amount = parseAmount(text)

  function changeUnit(key: string) {
    const next = units.find((candidate) => candidate.key === key)
    if (!next) return
    setUnitKey(key)
    setText(amountFieldText(setupForUnit(food, next).initial, next))
    setError(null)
  }

  function nudge(dir: 1 | -1) {
    setText(amountFieldText(stepAmount(amount ?? 0, dir, setup), unit))
    setError(null)
  }

  const stepButton = (dir: 1 | -1, name: string, Icon: typeof Minus) => (
    <Button type="button" size="icon" variant="outline" aria-label={`${name} ${unit.label}`} disabled={busy} onClick={() => nudge(dir)}>
      <Icon strokeWidth={1.9} aria-hidden />
    </Button>
  )

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const grams = amount === null ? null : toGrams(amount, unit)
    if (grams === null || grams <= 0 || grams > MAX_GRAMS) {
      setError('Pon una cantidad válida.')
      return
    }
    setBusy(true)
    setError(null)
    const { data: taken, error: failure } = await spendFoodStock(householdId, food.id, grams)
    if (failure) {
      setError(failure.message)
      setBusy(false)
      return
    }
    await onDone(usedNotice(food.name, taken, grams, setup.unit), false)
    setBusy(false)
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-1.5 rounded-card bg-card p-3 shadow-recipiente dark:ring-1 dark:ring-border">
      <div className={units.length > 1 ? 'flex flex-col gap-2' : 'flex items-end gap-2'}>
        <AmountWithUnit
          label="Usar"
          value={text}
          unit={unit}
          units={units}
          onUnitChange={changeUnit}
          onChange={setText}
          errorId={error ? errorId : undefined}
          disabled={busy}
          before={stepButton(-1, 'Menos', Minus)}
          after={stepButton(1, 'Más', Plus)}
        />
        <Button type="submit" disabled={busy}>
          {busy ? 'Usando…' : 'Usar'}
        </Button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}

import { useState, type FormEvent } from 'react'
import { AmountWithUnit } from '@/components/AmountWithUnit'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { convertText, foodAmountUnits, GRAMS_UNIT, toGrams, unitNamed } from '@/lib/amountUnits'
import type { Food } from '@/lib/foods'
import { parseAmount } from '@/lib/fractions'
import { spendStockItem } from '@/lib/stock'
import { gramsLabel, onlyWholeEnvelopes, rowQuantity, takeFrom } from '@/lib/stockRows'
import { amountText, usedNotice, type UsedUnit } from '@/lib/stockUse'
import { displayUnit } from '@/lib/stockView'
import { allText, removeWithUndo, type PanelProps } from './packActions'

const MAX_GRAMS = 100000
const MODES = [
  { value: 'part', label: 'Una parte' },
  { value: 'all', label: 'Todo' },
] as const

// «Usar»: lo comido de este envase. Si lo vacía se puede deshacer; una parte, no.
export function UsePanel({ food, total, ...props }: PanelProps & { food: Food; total: string }) {
  const { row, name, householdId, busy, finish } = props
  const units = foodAmountUnits(food)
  const [mode, setMode] = useState<'part' | 'all'>('part')
  const [unitKey, setUnitKey] = useState(() => unitNamed(units, displayUnit(food)?.name).key)
  const unit = units.find((candidate) => candidate.key === unitKey) ?? GRAMS_UNIT
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(false)
  const has = rowQuantity(row)
  const usedUnit: UsedUnit = unit.key === GRAMS_UNIT.key ? null : { name: unit.label, grams: unit.grams }

  const typed = () => {
    const amount = parseAmount(text)
    const grams = amount === null ? null : toGrams(amount, unit)
    return grams === null || grams <= 0 || grams > MAX_GRAMS ? null : grams
  }
  const grams = mode === 'all' ? has : typed()
  const left = grams === null ? null : has - grams
  const label = mode === 'all' ? `Usar ${allText(total, food)}` : grams === null ? 'Usar' : `Usar ${amountText(grams, usedUnit)}`

  const changeUnit = (key: string) => {
    const next = units.find((candidate) => candidate.key === key)
    if (!next) return
    setUnitKey(key)
    setText(convertText(text, unit, next))
    setInvalid(false)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (grams === null) return setInvalid(true)
    const allocations = takeFrom(row.items, grams)
    if (onlyWholeEnvelopes(allocations, row.per)) {
      const taken = allocations.reduce((sum, part) => sum + part.quantity, 0)
      const done = `Usados ${amountText(taken, usedUnit)} de ${name.toLowerCase()}.`
      return void removeWithUndo({ food, ...props }, allocations, 'consume', done)
    }
    let taken = 0
    void finish(
      row.key,
      () => usedNotice(name, taken, grams, usedUnit, has - taken),
      async () => {
        for (const { item, quantity } of allocations) {
          const result = await spendStockItem(householdId, item.id, quantity)
          if (result.error) return { data: null, error: result.error }
          taken += result.data
        }
        return { data: null, error: null }
      },
    )
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      <Segmented label="Cuánto usar" options={MODES} value={mode} onChange={(next) => setMode(next)} />
      {mode === 'part' && (
        <AmountWithUnit
          label="Cantidad usada"
          value={text}
          unit={unit}
          units={units}
          errorId={invalid ? `use-${row.key}` : undefined}
          disabled={busy}
          onUnitChange={changeUnit}
          onChange={(value) => {
            setText(value)
            setInvalid(false)
          }}
        />
      )}
      {invalid && (
        <p id={`use-${row.key}`} role="alert" className="text-body text-destructive">
          Pon una cantidad válida.
        </p>
      )}
      <p className="text-label font-normal tabular-nums text-muted-foreground">
        {left !== null && left > 0.5 ? `Quedan ${gramsLabel(left)}. ` : ''}Cuenta como comido.
      </p>
      <Button type="submit" disabled={busy}>
        {label}
      </Button>
    </form>
  )
}

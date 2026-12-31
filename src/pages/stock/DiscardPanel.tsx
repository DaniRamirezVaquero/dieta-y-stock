import { useState, type FormEvent } from 'react'
import { AmountWithUnit } from '@/components/AmountWithUnit'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { convertText, foodAmountUnits, GRAMS_UNIT, SERVINGS_UNIT, toGrams, unitNamed } from '@/lib/amountUnits'
import { parseAmount } from '@/lib/fractions'
import { isFeminine, packName, packsGrams, packsText, rowQuantity, takeFrom } from '@/lib/stockRows'
import { amountText, type UsedUnit } from '@/lib/stockUse'
import { displayUnit, LOCATION_FROM } from '@/lib/stockView'
import { pluralizeUnit } from '@/lib/text'
import { CountStepper } from './CountStepper'
import { removeWithUndo, thrownText, type PanelProps } from './packActions'

const MODES = [
  { value: 'all', label: 'Todo' },
  { value: 'part', label: 'Una parte' },
] as const

// «Tirar»: este panel es la confirmación. El botón dice cuánto y de dónde, y después se puede deshacer.
export function DiscardPanel(props: PanelProps & { total: string }) {
  const { row, food, total, busy } = props
  const dish = row.items[0].dishId !== null
  const several = row.count !== null && row.count > 1
  const units = dish ? [SERVINGS_UNIT] : foodAmountUnits(food)
  const [mode, setMode] = useState<'all' | 'part'>('all')
  const [unitKey, setUnitKey] = useState(() => (dish ? SERVINGS_UNIT : unitNamed(units, displayUnit(food)?.name)).key)
  const unit = units.find((candidate) => candidate.key === unitKey) ?? GRAMS_UNIT
  const [text, setText] = useState('')
  const [count, setCount] = useState(1)
  const [invalid, setInvalid] = useState(false)
  const has = rowQuantity(row)
  const usedUnit: UsedUnit = unit.key === GRAMS_UNIT.key || dish ? null : { name: unit.label, grams: unit.grams }

  const typed = () => {
    const amount = parseAmount(text)
    if (amount === null || amount <= 0) return null
    const grams = dish ? amount : toGrams(amount, unit)
    if (grams === null || grams > has + 0.5 || (dish && !Number.isInteger(grams))) return null
    return Math.min(grams, has)
  }
  const grams = several ? packsGrams(row, count) : mode === 'all' ? has : typed()
  const amount = several
    ? packsText(count, food)
    : mode === 'all'
      ? total
      : grams === null
        ? null
        : dish
          ? `${grams} rac.`
          : amountText(grams, usedUnit)
  const from = LOCATION_FROM[row.location]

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
    if (grams === null || amount === null) return setInvalid(true)
    void removeWithUndo(props, takeFrom(row.items, grams), 'discard', `${thrownText(amount, food)} ${from}.`)
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      {several ? (
        <CountStepper
          label={`${isFeminine(packName(food)) ? 'Cuántas' : 'Cuántos'} ${pluralizeUnit(2, packName(food)).slice(2)}`}
          value={count}
          min={1}
          max={row.count as number}
          suffix={`de ${row.count}`}
          disabled={busy}
          onChange={setCount}
        />
      ) : (
        <>
          <Segmented label="Cuánto tirar" options={MODES} value={mode} onChange={(next) => setMode(next)} />
          {mode === 'part' && (
            <AmountWithUnit
              label={dish ? 'Raciones' : 'Cantidad a tirar'}
              value={text}
              unit={unit}
              units={units}
              errorId={invalid ? `discard-${row.key}` : undefined}
              disabled={busy}
              onUnitChange={changeUnit}
              onChange={(value) => {
                setText(value)
                setInvalid(false)
              }}
            />
          )}
          {invalid && (
            <p id={`discard-${row.key}`} role="alert" className="text-body text-destructive">
              Pon una cantidad que no pase de lo que hay.
            </p>
          )}
        </>
      )}
      <p className="text-label font-normal text-muted-foreground">Cuenta como comida tirada.</p>
      <Button type="submit" variant="destructive" disabled={busy}>
        {amount === null ? `Tirar ${from}` : `Tirar ${amount} ${from}`}
      </Button>
    </form>
  )
}

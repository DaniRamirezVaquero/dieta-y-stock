import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ConfirmPanel } from '@/components/ConfirmPanel'
import { QuantityField } from '@/components/QuantityField'
import { Button } from '@/components/ui/button'
import { foodAmountUnits, GRAMS_UNIT, convertText, toGrams, unitNamed } from '@/lib/amountUnits'
import type { Food } from '@/lib/foods'
import { parseAmount } from '@/lib/fractions'
import type { UsedUnit } from '@/lib/stockUse'
import { displayUnit } from '@/lib/stockView'

const MAX_GRAMS = 100000

type UsePackFormProps = {
  food: Food
  busy: boolean
  // Lo que hay en este envase: en gramos, como se enseña, si son varios iguales y si está abierto.
  pack: { grams: number; amount: string; several: boolean; opened: boolean }
  // Gasta de este envase; se resuelve a true si se ha guardado.
  onUse: (grams: number, unit: UsedUnit) => Promise<boolean>
}

// «He usado»: se sabe de qué envase se ha cogido, así que la cantidad se apunta en él. Empieza vacío.
export function UsePackForm({ food, busy, pack, onUse }: UsePackFormProps) {
  const units = foodAmountUnits(food)
  const [unitKey, setUnitKey] = useState(() => unitNamed(units, displayUnit(food)?.name).key)
  const unit = units.find((candidate) => candidate.key === unitKey) ?? GRAMS_UNIT
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(false)
  const labelId = useId()
  // Gramos que dejarían el envase vacío y esperan confirmación: uno vacío no revive.
  const [emptying, setEmptying] = useState<number | null>(null)
  const submitButton = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef(false)

  useEffect(() => {
    if (emptying !== null) cancel.current?.focus()
    else if (returnFocus.current) submitButton.current?.focus()
    returnFocus.current = false
  }, [emptying])

  const closeQuestion = () => {
    returnFocus.current = true
    setEmptying(null)
  }

  function write(value: string) {
    setText(value)
    setInvalid(false)
    setEmptying(null)
  }

  function changeUnit(key: string) {
    const next = units.find((candidate) => candidate.key === key)
    if (!next) return
    setUnitKey(key)
    write(convertText(text, unit, next))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const amount = parseAmount(text)
    const grams = amount === null ? null : toGrams(amount, unit)
    if (grams === null || grams <= 0 || grams > MAX_GRAMS) {
      setInvalid(true)
      return
    }
    // La misma cuenta que `use_stock_item`: de un cerrado, medio gramo de resto se va con lo demás.
    if (grams >= pack.grams - (pack.opened ? 0 : 0.5)) return setEmptying(grams)
    await save(grams)
  }

  async function save(grams: number) {
    const saved = await onUse(grams, unit.key === GRAMS_UNIT.key ? null : { name: unit.label, grams: unit.grams })
    if (saved) setText('')
  }

  return (
    <div className="flex flex-col gap-2">
      <form onSubmit={submit} noValidate aria-labelledby={labelId} className="flex items-start gap-2">
        <span id={labelId} className="flex min-h-11 min-w-0 flex-1 items-center text-body font-[650]">
          He usado
        </span>
        <QuantityField
          value={text}
          unit={unit}
          units={units}
          onUnitChange={changeUnit}
          onChange={write}
          foodName={food.name}
          inputLabel={`Cantidad usada de este envase (${unit.label})`}
          error={invalid ? 'Pon una cantidad válida.' : undefined}
          disabled={busy}
        />
        <Button ref={submitButton} type="submit" disabled={busy}>
          Usar
        </Button>
      </form>
      {emptying !== null && (
        <ConfirmPanel
          cancelRef={cancel}
          question={pack.several ? '¿Gastar todos?' : '¿Vaciar este envase?'}
          detail={`Hay ${pack.amount}. No se puede deshacer.`}
          confirmLabel="Sí, vaciar"
          onConfirm={() => {
            closeQuestion()
            if (!busy) void save(emptying)
          }}
          onCancel={closeQuestion}
          className="bg-secondary"
        />
      )}
    </div>
  )
}

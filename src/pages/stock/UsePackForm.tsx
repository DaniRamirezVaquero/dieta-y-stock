import { useId, useState, type FormEvent } from 'react'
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
  // Gasta de este envase; se resuelve a true si se ha guardado.
  onUse: (grams: number, unit: UsedUnit) => Promise<boolean>
}

// «He usado»: se sabe de qué envase se ha cogido, así que la cantidad se apunta en él. Empieza vacío.
export function UsePackForm({ food, busy, onUse }: UsePackFormProps) {
  const units = foodAmountUnits(food)
  const [unitKey, setUnitKey] = useState(() => unitNamed(units, displayUnit(food)?.name).key)
  const unit = units.find((candidate) => candidate.key === unitKey) ?? GRAMS_UNIT
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(false)
  const labelId = useId()

  function write(value: string) {
    setText(value)
    setInvalid(false)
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
    const saved = await onUse(grams, unit.key === GRAMS_UNIT.key ? null : { name: unit.label, grams: unit.grams })
    if (saved) setText('')
  }

  return (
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
      <Button type="submit" disabled={busy}>
        Usar
      </Button>
    </form>
  )
}

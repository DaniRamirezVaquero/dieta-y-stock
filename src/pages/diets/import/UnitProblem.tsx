import { useId, useState, type FormEvent } from 'react'
import { Field } from '@/components/Field'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import { unitsOfFood, type Catalog, type ImportDraft } from '@/lib/dietImport'
import { addUnit, isValidUnitGrams, resolveUnit, UNKNOWN_UNIT, type Problem } from '@/lib/dietProblems'
import { UNIT_GRAMS_MAX } from '@/lib/foods'
import { parseDecimal } from '@/lib/nutrition'
import { sentenceCase } from '@/lib/text'

const NO_CHOICE = ''
const GRAMS = 'grams'
const ADD = 'add'
const GRAMS_ERROR = `Escribe cuántos gramos pesa: más de 0 y hasta ${UNIT_GRAMS_MAX}.`

type UnitProblemProps = {
  problem: Extract<Problem, { kind: 'unit' }>
  draft: ImportDraft
  catalog: Catalog
  onChange: (draft: ImportDraft) => void
}

// Una unidad que el alimento no tiene: se cambia por una de las suyas o se añade escribiendo cuánto pesa.
export function UnitProblem({ problem, draft, catalog, onChange }: UnitProblemProps) {
  const [adding, setAdding] = useState(false)
  const [grams, setGrams] = useState('')
  const [invalid, setInvalid] = useState(false)
  const errorId = useId()
  const { foodId, foodName, unitName } = problem
  const name = sentenceCase(unitName)

  const units = unitsOfFood(draft, catalog, foodId)
  const unknown = unitName === UNKNOWN_UNIT
  // «g» conservaría el número («2 puñados» → 2 g): solo si no queda otra salida (sin nombre que añadir ni unidades).
  const options = [
    { value: NO_CHOICE, label: 'Elige…' },
    ...(unknown ? [] : [{ value: ADD, label: `Añadir «${name}»…` }]),
    ...(unknown && units.length === 0 ? [{ value: GRAMS, label: 'g' }] : []),
    ...units.map((unit) => ({ value: unit.id, label: unit.name })),
  ]

  function choose(id: string) {
    setAdding(id === ADD)
    if (id === NO_CHOICE || id === ADD) return
    onChange(resolveUnit(draft, foodId, unitName, id === GRAMS ? null : id, catalog))
  }

  function handleAdd(event: FormEvent) {
    event.preventDefault()
    const value = parseDecimal(grams)
    if (value === null || !isValidUnitGrams(value)) return setInvalid(true)
    onChange(addUnit(draft, catalog, foodId, unitName, value))
  }

  return (
    <div className="flex flex-col gap-3">
      <NativeSelect label={`Unidad «${unitName}» de ${foodName}`} value={adding ? ADD : NO_CHOICE} options={options} onChange={choose} />
      {adding && (
        <form className="flex flex-col gap-2" noValidate onSubmit={handleAdd}>
          <Field
            label={`Gramos de «${name}»`}
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            errorId={invalid ? errorId : undefined}
            value={grams}
            onChange={(event) => {
              setGrams(event.target.value)
              setInvalid(false)
            }}
          />
          {invalid && (
            <p id={errorId} role="alert" className="text-body text-destructive">
              {GRAMS_ERROR}
            </p>
          )}
          <Button type="submit" variant="outline">
            Añadir unidad
          </Button>
        </form>
      )}
    </div>
  )
}

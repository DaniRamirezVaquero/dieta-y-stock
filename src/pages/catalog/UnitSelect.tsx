import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Field } from '@/components/Field'
import { SelectField } from '@/components/SelectField'
import { Button } from '@/components/ui/button'
import { UNIT_GRAMS_MAX, type FoodDraft } from '@/lib/foods'
import { formatNumber, parseDecimal } from '@/lib/nutrition'

const ADD_UNIT = '__add-unit__'
const UNIT_NAME_MAX = 30

type NewUnit = { name: string; grams: string }

// La unidad nueva que escribe la persona, ya validada; si no vale, qué corregir.
function checkUnit(name: string, grams: string, existing: string[]): { unit: NewUnit; error: null } | { unit: null; error: string } {
  const clean = name.trim()
  if (clean === '') return { unit: null, error: 'Escribe el nombre de la unidad.' }
  if (clean.length > UNIT_NAME_MAX) return { unit: null, error: `El nombre admite hasta ${UNIT_NAME_MAX} caracteres.` }
  if (existing.some((other) => other.toLowerCase() === clean.toLowerCase())) return { unit: null, error: `Ya tienes una unidad «${clean}».` }
  const value = parseDecimal(grams)
  if (value === null || value <= 0 || value > UNIT_GRAMS_MAX) return { unit: null, error: `Los gramos van entre 0 y ${UNIT_GRAMS_MAX}.` }
  return { unit: { name: clean, grams: formatNumber(value) }, error: null }
}

type AddUnitRowProps = { existing: string[]; onAdd: (unit: NewUnit) => void; onCancel: () => void }

function AddUnitRow({ existing, onAdd, onCancel }: AddUnitRowProps) {
  const [name, setName] = useState('')
  const [grams, setGrams] = useState('')
  const [error, setError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    nameRef.current?.focus()
  }, [])

  function submit() {
    const checked = checkUnit(name, grams, existing)
    if (checked.error !== null) return setError(checked.error)
    onAdd(checked.unit)
  }

  // Dentro del formulario de la ficha, Intro no debe guardar el alimento: añade la unidad.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault()
      submit()
    } else if (event.key === 'Escape') {
      event.stopPropagation()
      onCancel()
    }
  }

  return (
    <div role="group" aria-label="Unidad nueva" onKeyDown={onKeyDown} className="flex flex-col gap-2 rounded-inner bg-secondary p-3">
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <Field ref={nameRef} label="Nombre de la unidad" placeholder="lata" maxLength={UNIT_NAME_MAX} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="w-24">
          <Field label="Gramos de la unidad" inputMode="decimal" autoComplete="off" className="tabular-nums" value={grams} onChange={(event) => setGrams(event.target.value)} />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" onClick={submit}>
          Añadir
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

type UnitSelectProps = {
  label: string
  hint: string
  errorId?: string
  // Lo que significa no elegir ninguna unidad («Ninguna», «Gramos»).
  none: { value: ''; label: string }
  units: FoodDraft['units']
  value: string
  onChange: (value: string) => void
  // La unidad nueva se añade a las caseras y queda elegida: lo resuelve quien tiene el borrador.
  onAddUnit: (unit: NewUnit) => void
}

// Desplegable de una de las unidades caseras con la opción «Añadir unidad…», que abre una fila para crearla aquí mismo.
export function UnitSelect({ label, hint, errorId, none, units, value, onChange, onAddUnit }: UnitSelectProps) {
  const [adding, setAdding] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const names = units.map((unit) => unit.name.trim()).filter((name) => name !== '')
  const options = [none, ...names.map((name) => ({ value: name, label: name })), { value: ADD_UNIT, label: 'Añadir unidad…' }]
  const close = () => {
    setAdding(false)
    root.current?.querySelector('select')?.focus()
  }

  return (
    <div ref={root} className="flex flex-col gap-2">
      <SelectField
        label={label}
        hint={hint}
        errorId={errorId}
        options={options}
        value={adding ? ADD_UNIT : value}
        onChange={(next) => {
          setAdding(next === ADD_UNIT)
          if (next !== ADD_UNIT) onChange(next)
        }}
      />
      {adding && (
        <AddUnitRow
          existing={names}
          onCancel={close}
          onAdd={(unit) => {
            onAddUnit(unit)
            close()
          }}
        />
      )}
    </div>
  )
}

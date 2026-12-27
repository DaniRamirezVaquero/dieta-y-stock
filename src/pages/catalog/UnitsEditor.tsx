import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { UNIT_GRAMS_MAX, type FoodDraft } from '@/lib/foods'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import { unitProblem } from '@/lib/unitProblems'

const UNIT_NAME_MAX = 30

type Units = FoodDraft['units']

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
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field ref={nameRef} label="Nombre" aria-label="Nombre de la unidad" placeholder="lata" maxLength={UNIT_NAME_MAX} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="w-24">
          <Field label="Pesa (g)" aria-label="Gramos de la unidad" inputMode="decimal" autoComplete="off" className="tabular-nums" value={grams} onChange={(event) => setGrams(event.target.value)} />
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

type UnitsEditorProps = {
  units: Units
  onChange: (units: Units) => void
  // id del mensaje de error si lo que falla son las unidades: marca el campo concreto para llevar allí el foco.
  errorId?: string
  // Las que de verdad se validan al guardar.
  checked?: Units
}

export function UnitsEditor({ units, onChange, errorId, checked = units }: UnitsEditorProps) {
  const problem = errorId ? unitProblem(checked) : null
  const errorFor = (key: string, part: 'name' | 'grams') => (problem?.key === key && problem.part === part ? errorId : undefined)
  const update = (index: number, patch: Partial<Units[number]>) =>
    onChange(units.map((unit, i) => (i === index ? { ...unit, ...patch } : unit)))

  const [adding, setAdding] = useState(false)
  const addButton = useRef<HTMLButtonElement>(null)
  const names = units.map((unit) => unit.name.trim()).filter((name) => name !== '')
  const close = () => {
    flushSync(() => setAdding(false))
    addButton.current?.focus()
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-label font-normal text-muted-foreground">
        Para medir, servir o comprar por piezas. Ejemplo: 1 tostada = 30 g.
      </p>
      {units.length > 0 && (
        <div className="flex gap-2 text-label text-muted-foreground" aria-hidden>
          <span className="flex-1">Unidad</span>
          <span className="w-24">Pesa</span>
          <span className="w-11" />
        </div>
      )}
      {units.map((unit, index) => (
        <div key={unit.key} role="group" aria-label={`Unidad ${index + 1}${unit.name.trim() ? `: ${unit.name.trim()}` : ''}`} className="flex items-center gap-2">
          <Input
            aria-label="Unidad"
            placeholder="tostada"
            maxLength={30}
            autoComplete="off"
            className="min-w-0 flex-1"
            aria-invalid={errorFor(unit.key, 'name') ? true : undefined}
            aria-describedby={errorFor(unit.key, 'name')}
            value={unit.name}
            onChange={(event) => update(index, { name: event.target.value })}
          />
          <div className="relative w-24 shrink-0">
            <Input
              aria-label="Gramos"
              inputMode="decimal"
              autoComplete="off"
              className="pr-7 tabular-nums"
              aria-invalid={errorFor(unit.key, 'grams') ? true : undefined}
              aria-describedby={errorFor(unit.key, 'grams')}
              value={unit.grams}
              onChange={(event) => update(index, { grams: event.target.value })}
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-label font-normal text-muted-foreground" aria-hidden>
              g
            </span>
          </div>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={`Quitar ${unit.name || 'unidad'}`}
            onClick={() => onChange(units.filter((_, i) => i !== index))}
          >
            <Trash2 strokeWidth={1.9} aria-hidden />
          </Button>
        </div>
      ))}
      {adding ? (
        <AddUnitRow
          existing={names}
          onCancel={close}
          onAdd={(unit) => {
            onChange([...units, { key: crypto.randomUUID(), ...unit }])
            close()
          }}
        />
      ) : (
        <Button ref={addButton} type="button" variant="outline" onClick={() => setAdding(true)}>
          <Plus strokeWidth={1.9} aria-hidden />
          Añadir unidad
        </Button>
      )}
    </div>
  )
}

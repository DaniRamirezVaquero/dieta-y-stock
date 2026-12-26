import { useId, useRef, useState } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { todayInMadrid } from '@/lib/dates'
import { RANGE_ERROR_TEXT, rangeDates, type RangeError } from '@/lib/mealRange'
import { setAwayRange } from '@/lib/plan'
import type { PlanAway } from '@/lib/planResolve'
import type { PlanPerson } from '@/lib/planWeek'
import { useOnOpenedByPerson } from '@/lib/useOnOpenedByPerson'

type AwayRangeProps = {
  // Si el plegable que lo contiene está abierto: al abrirlo la persona, el foco va al primer campo.
  open: boolean
  householdId: string
  people: PlanPerson[]
  // Se llama tras guardar: la pantalla vuelve al plan.
  onMarked: (marked: MarkedAway) => void
}

// Lo que se acaba de marcar; `added` son solo las filas nuevas, las que «Deshacer» borra.
export type MarkedAway = { from: string; to: string; names: string[]; added: PlanAway[] }

// Ausencias de varios días hacia delante: esas comidas ni se planifican ni se compran.
export function AwayRange({ open, householdId, people, onMarked }: AwayRangeProps) {
  const today = todayInMadrid()
  const [from, setFrom] = useState(today)
  // «Hasta» sigue a «Desde» mientras nadie lo toque.
  const [toValue, setTo] = useState<string | null>(null)
  const to = toValue ?? from
  const [excluded, setExcluded] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const errorId = useId()
  const busyRef = useRef(false)

  useOnOpenedByPerson(open, () => {
    panel.current?.querySelector<HTMLInputElement>('input')?.focus()
    panel.current?.scrollIntoView?.({ block: 'nearest' })
  })

  // El foco va al campo que arregla el error: «Desde» si falta o ya pasó, «Hasta» en el resto.
  const focusFor = (cause: RangeError) => {
    const [fromInput, toInput] = panel.current?.querySelectorAll<HTMLInputElement>('input[type="date"]') ?? []
    const target = cause === 'past' || (cause === 'missing' && !from) ? fromInput : toInput
    target?.focus()
  }

  const chosen = people.filter((person) => !excluded.includes(person.userId))

  const mark = async () => {
    if (busyRef.current) return
    setError(null)
    const checked = rangeDates(from, to, { min: today })
    if ('error' in checked) {
      setError(RANGE_ERROR_TEXT[checked.error])
      return focusFor(checked.error)
    }
    const { dates } = checked
    if (chosen.length === 0) return setError('Elige al menos a una persona.')
    busyRef.current = true
    setBusy(true)
    const result = await setAwayRange(householdId, dates, chosen.map((person) => person.userId))
    busyRef.current = false
    setBusy(false)
    if (result.error) return setError(result.error.message)
    onMarked({ from: dates[0], to: dates[dates.length - 1], names: chosen.map((person) => person.name), added: result.data })
  }

  return (
    <div ref={panel} className="flex flex-col gap-3 pt-1">
      <div className="grid grid-cols-1 gap-2">
        <Field
          label="Desde"
          type="date"
          min={today}
          value={from}
          errorId={error ? errorId : undefined}
          onChange={(event) => setFrom(event.target.value)}
        />
        <Field
          label="Hasta"
          type="date"
          min={from || today}
          value={to}
          errorId={error ? errorId : undefined}
          onChange={(event) => setTo(event.target.value)}
        />
      </div>
      {people.length > 1 && (
        <fieldset className="flex flex-col">
          <legend className="text-label">Quién</legend>
          {people.map((person) => (
            <CheckboxRow
              key={person.userId}
              label={person.name}
              checked={!excluded.includes(person.userId)}
              onChange={(checked) =>
                setExcluded((ids) => (checked ? ids.filter((id) => id !== person.userId) : [...ids, person.userId]))
              }
            />
          ))}
        </fieldset>
      )}
      <p className="text-body text-muted-foreground">Esos días no se planifican ni se compran.</p>
      <Button type="button" disabled={busy} onClick={() => void mark()}>
        Marcar fuera
      </Button>
      <p id={errorId} role="alert" className="text-body text-destructive empty:hidden">
        {error}
      </p>
    </div>
  )
}

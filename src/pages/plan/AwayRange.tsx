import { CalendarRange } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDayRecent, todayInMadrid } from '@/lib/dates'
import { RANGE_ERROR_TEXT, rangeDates, type RangeError } from '@/lib/mealRange'
import { setAwayRange } from '@/lib/plan'
import type { PlanPerson } from '@/lib/planWeek'
import { useOnOpenedByPerson } from '@/lib/useOnOpenedByPerson'

type AwayRangeProps = {
  householdId: string
  people: PlanPerson[]
  // Se llama tras guardar, para recargar el plan.
  onChanged: () => void
}

function whoText(names: string[]): string {
  return names.length === 1 ? `${names[0]} come` : `${names.slice(0, -1).join(', ')} y ${names.at(-1)} comen`
}

// Ausencias de varios días hacia delante: esas comidas ni se planifican ni se compran.
export function AwayRange({ householdId, people, onChanged }: AwayRangeProps) {
  const today = todayInMadrid()
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState(today)
  // «Hasta» sigue a «Desde» mientras nadie lo toque.
  const [toValue, setTo] = useState<string | null>(null)
  const to = toValue ?? from
  const [excluded, setExcluded] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const panelId = useId()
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

  const apply = async (away: boolean) => {
    if (busyRef.current) return
    setMessage(null)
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
    const result = await setAwayRange(householdId, dates, chosen.map((person) => person.userId), away)
    busyRef.current = false
    setBusy(false)
    if (result.error) return setError(result.error.message)
    const range = `Del ${formatDayRecent(from, today)} al ${formatDayRecent(to, today)}`
    const names = chosen.map((person) => person.name)
    setMessage(away ? `${range}, ${whoText(names)} fuera.` : `${range}, ausencias quitadas de ${names.join(' y ')}.`)
    onChanged()
  }

  return (
    <section className="flex flex-col gap-3">
      <Button type="button" variant="outline" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((now) => !now)}>
        <CalendarRange aria-hidden />
        Fuera varios días
      </Button>
      <Card id={panelId} ref={panel} hidden={!open}>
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
        <Button type="button" disabled={busy} onClick={() => void apply(true)}>
          Marcar fuera
        </Button>
        <p id={errorId} role="alert" className="text-body text-destructive empty:hidden">
          {error}
        </p>
        <p role="status" className="text-body text-muted-foreground tabular-nums empty:hidden">
          {message}
        </p>
        <div className="border-t border-border pt-2">
          <Button type="button" variant="ghost" className="min-h-11 w-full" disabled={busy} onClick={() => void apply(false)}>
            Quitar ausencias
          </Button>
        </div>
      </Card>
    </section>
  )
}

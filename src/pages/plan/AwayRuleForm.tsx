import { useEffect, useId, useRef, useState } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import { todayInMadrid } from '@/lib/dates'
import { MEAL_LABEL, MEAL_ORDER, WEEKDAY_LABEL, type MealType, type Weekday } from '@/lib/dietLabels'
import { createAwayRule } from '@/lib/plan'
import { END_ERROR, NO_DAYS_ERROR, ruleAddedText, ruleInputError } from '@/lib/planAwayRules'
import type { PlanPerson } from '@/lib/planWeek'

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7]
const MEAL_OPTIONS = MEAL_ORDER.map((meal) => ({ value: meal, label: MEAL_LABEL[meal] }))

type AwayRuleFormProps = {
  householdId: string
  // Las personas cuyas reglas puede escribir quien usa la app (nunca vacío).
  people: PlanPerson[]
  userId: string
  onCreated: () => void
}

// El campo que arregla el error.
type Culprit = 'days' | 'from' | 'to'
const culpritOf = (message: string): Culprit =>
  message === NO_DAYS_ERROR ? 'days' : message === END_ERROR ? 'to' : 'from'

export function AwayRuleForm({ householdId, people, userId, onCreated }: AwayRuleFormProps) {
  const today = todayInMadrid()
  const [chosen, setChosen] = useState(userId)
  const [meal, setMeal] = useState<MealType>('breakfast')
  const [weekdays, setWeekdays] = useState<Weekday[]>([])
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<{ message: string; culprit: Culprit | null } | null>(null)
  const form = useRef<HTMLDivElement>(null)
  const status = useRef<HTMLParagraphElement>(null)
  const busyRef = useRef(false)
  const errorId = useId()

  // «Guardar regla» se desactiva mientras guarda y pierde el foco: al acabar, pasa al aviso. Va en un efecto porque
  // el aviso vacío está oculto (empty:hidden) y un navegador no lo enfoca.
  useEffect(() => {
    if (message) status.current?.focus()
  }, [message])

  const person = people.find((candidate) => candidate.userId === chosen) ?? people[0]
  const errorFor = (field: Culprit) => (error?.culprit === field ? errorId : undefined)

  const focusOn = (culprit: Culprit) => {
    const [fromInput, toInput] = form.current?.querySelectorAll<HTMLInputElement>('input[type="date"]') ?? []
    const day = form.current?.querySelector<HTMLInputElement>('input[type="checkbox"]')
    const target = { days: day, from: fromInput, to: toInput }[culprit]
    target?.focus()
  }

  const toggleDay = (day: Weekday, checked: boolean) =>
    setWeekdays((days) => (checked ? [...days, day].sort((a, b) => a - b) : days.filter((other) => other !== day)))

  const save = async () => {
    if (busyRef.current) return
    setMessage(null)
    setError(null)
    const input = { userId: person.userId, meal, weekdays, startsOn: from, endsOn: to || null }
    const invalid = ruleInputError(input, today)
    if (invalid) {
      const culprit = culpritOf(invalid)
      setError({ message: invalid, culprit })
      return focusOn(culprit)
    }
    busyRef.current = true
    setBusy(true)
    const result = await createAwayRule(householdId, input)
    busyRef.current = false
    setBusy(false)
    if (result.error) return setError({ message: result.error.message, culprit: null })
    setMessage(ruleAddedText(person.name, meal, weekdays))
    setWeekdays([])
    setTo('')
    onCreated()
  }

  return (
    <div ref={form} className="flex flex-col gap-3">
      {people.length > 1 && (
        <NativeSelect
          label="Quién"
          value={person.userId}
          onChange={setChosen}
          options={people.map((option) => ({ value: option.userId, label: option.name }))}
        />
      )}
      <NativeSelect label="Comida" value={meal} onChange={setMeal} options={MEAL_OPTIONS} />
      <fieldset className="flex flex-col">
        <legend className="text-label">Días</legend>
        <div className="grid grid-cols-2 gap-x-2">
          {WEEKDAYS.map((day) => (
            <CheckboxRow
              key={day}
              label={WEEKDAY_LABEL[day]}
              checked={weekdays.includes(day)}
              onChange={(checked) => toggleDay(day, checked)}
              aria-describedby={errorFor('days')}
            />
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-1 gap-2">
        <Field
          label="Desde"
          type="date"
          min={today}
          value={from}
          errorId={errorFor('from')}
          onChange={(event) => setFrom(event.target.value)}
        />
        <Field
          label="Hasta"
          type="date"
          min={from || today}
          value={to}
          hint="Déjalo vacío si no tiene fin."
          errorId={errorFor('to')}
          onChange={(event) => setTo(event.target.value)}
        />
      </div>
      <p className="text-body text-muted-foreground">
        Esas comidas salen fuera cada semana: ni se planifican ni se compran. Si un día comes en casa, desmarca «fuera» en
        esa comida.
      </p>
      <Button type="button" disabled={busy} onClick={() => void save()}>
        Guardar regla
      </Button>
      <p id={errorId} role="alert" className="text-body text-destructive empty:hidden">
        {error?.message}
      </p>
      <p ref={status} tabIndex={-1} role="status" className="text-body text-muted-foreground outline-none empty:hidden">
        {message}
      </p>
    </div>
  )
}

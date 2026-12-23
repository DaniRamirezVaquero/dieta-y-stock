import { Check } from 'lucide-react'
import { useRef, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { MAX_DAY_CUTOFF } from '@/lib/dates'
import { MEAL_ORDER } from '@/lib/dietLabels'
import type { DayKind, MealTimes } from '@/lib/mealSchedule'
import { MealTimesFields } from '@/pages/profile/MealTimesFields'

export const INVALID_MEAL_TIME = 'Escribe una hora válida en cada comida (por ejemplo, 14:30).'

type MealTimesFormProps = {
  initial: MealTimes
  // Si la carga falló, el mensaje se muestra y el formulario parte de las horas por defecto.
  loadError?: string | null
  onSubmit: (times: MealTimes) => Promise<string | null>
  initialDayStart: string
  onDayStartSubmit: (dayStart: string) => Promise<string | null>
}

const TIME_PATTERN = /^\d{2}:\d{2}$/
const DAY_KINDS: DayKind[] = ['workday', 'weekend']

const allValid = (times: MealTimes): boolean =>
  DAY_KINDS.every((kind) => MEAL_ORDER.every((meal) => TIME_PATTERN.test(times[kind][meal])))
const sameTimes = (a: MealTimes, b: MealTimes): boolean => JSON.stringify(a) === JSON.stringify(b)

// Guardado automático: cada hora se guarda al salir del campo si todas son válidas y algo ha cambiado.
export function MealTimesForm({ initial, loadError = null, onSubmit, initialDayStart, onDayStartSubmit }: MealTimesFormProps) {
  const [times, setTimes] = useState(initial)
  const [dayKind, setDayKind] = useState<DayKind>('workday')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const lastSaved = useRef(initial)
  const latest = useRef(0)

  async function commit() {
    if (!allValid(times)) {
      setSaved(false)
      setError(INVALID_MEAL_TIME)
      return
    }
    if (sameTimes(times, lastSaved.current)) return
    const attempt = ++latest.current
    setSaved(false)
    const message = await onSubmit(times)
    if (attempt !== latest.current) return
    if (message === null) lastSaved.current = times
    setError(message)
    setSaved(message === null)
  }

  const [dayStart, setDayStart] = useState(initialDayStart)
  const lastDayStart = useRef(initialDayStart)

  async function commitDayStart() {
    if (dayStart === lastDayStart.current) return
    setSaved(false)
    const message = await onDayStartSubmit(dayStart)
    if (message === null) lastDayStart.current = dayStart
    setError(message)
    setSaved(message === null)
  }

  const shownError = error ?? loadError

  return (
    <Card>
      <MealTimesFields
        value={times}
        dayKind={dayKind}
        onDayKindChange={setDayKind}
        onChange={(kind, meal, time) => {
          setSaved(false)
          setError(null)
          setTimes((current) => ({ ...current, [kind]: { ...current[kind], [meal]: time } }))
        }}
        onCommit={() => void commit()}
      />
      <div className="flex flex-col gap-1 border-t border-border pt-2">
        <div className="flex min-h-12 items-center justify-between gap-3">
          <label htmlFor="day-start" className="text-body">
            El día empieza a las
          </label>
          <Input
            id="day-start"
            type="time"
            max={MAX_DAY_CUTOFF}
            className="w-32 tabular-nums"
            value={dayStart}
            onChange={(event) => {
              setSaved(false)
              setError(null)
              setDayStart(event.target.value)
            }}
            onBlur={() => void commitDayStart()}
          />
        </div>
        <p className="text-label font-normal text-muted-foreground">
          Antes de esa hora, «Hoy» sigue siendo el día anterior. Como muy tarde, las 06:00.
        </p>
      </div>
      {shownError && (
        <p role="alert" className="text-body text-destructive">
          {shownError}
        </p>
      )}
      <p role="status" className="flex min-h-5 items-center gap-1.5 text-body font-[650] text-primary">
        {saved && (
          <>
            <Check className="size-5" strokeWidth={1.9} aria-hidden />
            Guardado.
          </>
        )}
      </p>
    </Card>
  )
}

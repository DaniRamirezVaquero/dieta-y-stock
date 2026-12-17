import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/Segmented'
import { MEAL_LABEL, MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { DayKind, MealTimes } from '@/lib/mealSchedule'

const DAY_KIND_OPTIONS: ReadonlyArray<{ value: DayKind; label: string }> = [
  { value: 'workday', label: 'Laborable' },
  { value: 'weekend', label: 'Fin de semana' },
]
const TIME_STEP_S = 300

type MealTimesFieldsProps = {
  value: MealTimes
  dayKind: DayKind
  onDayKindChange: (dayKind: DayKind) => void
  onChange: (dayKind: DayKind, meal: MealType, time: string) => void
  // Al salir de un campo: ahí se guarda.
  onCommit: () => void
}

// Las cinco horas de un tipo de día, en filas compactas: la comida a la izquierda y la hora a la derecha.
// Los avisos de «antes de cocinar» y la comida de «Ahora» siguen estas horas.
export function MealTimesFields({ value, dayKind, onDayKindChange, onChange, onCommit }: MealTimesFieldsProps) {
  return (
    <div className="flex flex-col gap-1">
      <Segmented label="Tipo de día" options={DAY_KIND_OPTIONS} value={dayKind} onChange={onDayKindChange} />
      <ul className="flex flex-col">
        {MEAL_ORDER.map((meal) => {
          const id = `meal-time-${dayKind}-${meal}`
          return (
            <li key={`${dayKind}-${meal}`} className="flex min-h-12 items-center justify-between gap-3">
              <label htmlFor={id} className="text-body">
                {MEAL_LABEL[meal]}
              </label>
              <Input
                id={id}
                type="time"
                step={TIME_STEP_S}
                className="w-32 tabular-nums"
                value={value[dayKind][meal]}
                onChange={(event) => onChange(dayKind, meal, event.target.value)}
                onBlur={onCommit}
              />
            </li>
          )
        })}
      </ul>
      <p className="pt-1 text-label font-normal text-muted-foreground">
        Los avisos de antes de cocinar y la comida de «Ahora» siguen estas horas.
      </p>
    </div>
  )
}

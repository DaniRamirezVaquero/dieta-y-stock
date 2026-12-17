import { useEffect, useId, useRef, useState } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import { MEAL_LABEL, WEEKDAY_LABEL, type MealType } from '@/lib/dietLabels'
import { dayPhrase, type CopySource, type MissingDay } from '@/lib/dietRepeats'

const sourceKey = (source: CopySource) => `${source.week}-${source.weekday}`

export type CopyDayPanelProps = {
  target: MissingDay
  sources: CopySource[]
  // Con una sola semana no se nombra.
  showWeek: boolean
  // Lo que trae esa comida en el día de origen.
  describeMeal: (source: CopySource, meal: MealType) => string
  busy: boolean
  error: string | null
  onCopy: (source: CopySource, meals: MealType[]) => void
  onCancel: () => void
}

// «Copiar de…» abierto en el sitio: de qué día y qué comidas.
export function CopyDayPanel(props: CopyDayPanelProps) {
  const { target, sources, showWeek, describeMeal, busy, error, onCopy, onCancel } = props
  const panel = useRef<HTMLDivElement>(null)
  const mealsId = useId()
  const [chosen, setChosen] = useState('')
  const [unchecked, setUnchecked] = useState<MealType[]>([])
  const source = sources.find((candidate) => sourceKey(candidate) === chosen) ?? sources[0]
  const meals = source?.meals.filter((meal) => !unchecked.includes(meal)) ?? []

  useEffect(() => {
    const first = panel.current?.querySelector<HTMLElement>('select, button')
    first?.focus({ preventScroll: true })
    panel.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  return (
    <div
      ref={panel}
      role="group"
      aria-label={`Copiar al ${dayPhrase(target.week, target.weekday, showWeek)}`}
      className="flex scroll-mb-24 flex-col gap-3 rounded-inner bg-muted p-3"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !busy) onCancel()
      }}
    >
      {source ? (
        <>
          <NativeSelect
            label="Copiar de"
            value={sourceKey(source)}
            disabled={busy}
            options={sources.map((candidate) => ({
              value: sourceKey(candidate),
              label: `${WEEKDAY_LABEL[candidate.weekday]}${showWeek ? ` · semana ${candidate.week}` : ''}`,
            }))}
            onChange={(value) => {
              setChosen(value)
              setUnchecked([])
            }}
          />
          <div role="group" aria-labelledby={mealsId}>
            <p id={mealsId} className="mb-1 text-label text-muted-foreground">
              Qué copiar
            </p>
            {source.meals.map((meal) => (
              <CheckboxRow
                key={meal}
                label={MEAL_LABEL[meal]}
                detail={describeMeal(source, meal)}
                checked={meals.includes(meal)}
                disabled={busy}
                onChange={(checked) =>
                  setUnchecked(checked ? unchecked.filter((other) => other !== meal) : [...unchecked, meal])
                }
              />
            ))}
          </div>
        </>
      ) : (
        <p className="text-body">Esta dieta no tiene otro día con esas comidas.</p>
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        {source && (
          /* Mientras copia, aria-disabled: con `disabled` el botón pulsado perdería el foco. */
          <Button
            type="button"
            className="flex-1 aria-disabled:opacity-50"
            disabled={meals.length === 0}
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) onCopy(source, meals)
            }}
          >
            {busy ? 'Copiando…' : 'Copiar'}
          </Button>
        )}
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { BackButton } from '@/components/BackLink'
import { CheckboxRow } from '@/components/CheckboxRow'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDayLong, isoWeekday } from '@/lib/dates'
import { MEAL_LABEL, WEEKDAY_SHORT } from '@/lib/dietLabels'
import { todayISO } from '@/lib/dates'
import { MIN_BATCH_MEALS, cookDaysFor, mealServings, splitServings, type BatchProposal } from '@/lib/planBatches'
import type { BatchMeal } from '@/lib/planResolve'
import { locationLabel, servingsLabel } from './planText'

type BatchEditorProps = {
  proposal: BatchProposal
  peopleCount: number
  saving: boolean
  error: string | null
  onCancel: () => void
  onSave: (input: { dishId: string; cookOn: string; meals: BatchMeal[] }) => void
}

const mealKey = (meal: { date: string; meal: string }) => `${meal.date}|${meal.meal}`
const dayCount = (days: number) => (days === 1 ? '1 día' : `${days} días`)

// Sub-vista «Revisar tanda»: día de cocinar y comidas que cubre. Las raciones salen del plan y de los «fuera».
export function BatchEditor({ proposal, peopleCount, saving, error, onCancel, onSave }: BatchEditorProps) {
  const [pickedCookOn, setPickedCookOn] = useState(proposal.cookOn)
  const [checked, setChecked] = useState(() => new Set(proposal.meals.map(mealKey)))
  const heading = useRef<HTMLHeadingElement>(null)

  // Es una pantalla nueva: se entra arriba y con el foco en el título.
  useEffect(() => {
    window.scrollTo(0, 0)
    heading.current?.focus()
  }, [])

  const chosen = proposal.meals.filter((meal) => checked.has(mealKey(meal)))
  // Los días de cocinar salen de la primera comida marcada: el servidor rechaza cocinar después de ella o con
  // más de dos días de antelación.
  const { options: cookDays, cookOn } = cookDaysFor(chosen, pickedCookOn, todayISO())
  const split = splitServings(chosen, cookOn, proposal.dish.fridgeDays, peopleCount, proposal.dish.id)
  const tooFew = chosen.length < MIN_BATCH_MEALS

  const toggle = (key: string, on: boolean) =>
    setChecked((current) => {
      const next = new Set(current)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })

  return (
    <div className="flex flex-col gap-4">
      <BackButton onClick={onCancel} label="Volver al plan" />
      <h1 ref={heading} tabIndex={-1} className="text-display outline-none">
        Tanda de {proposal.dish.name}
      </h1>
      <Card>
        {cookDays.length > 0 && (
          <NativeSelect
            label="Cocinar el"
            value={cookOn}
            onChange={setPickedCookOn}
            options={cookDays.map((day) => ({ value: day, label: formatDayLong(day) }))}
          />
        )}
        <div className="flex flex-col">
          <h2 className="text-section">Comidas</h2>
          {proposal.meals.map((meal) => {
            const servings = mealServings(meal, peopleCount, proposal.dish.id)
            return (
              <CheckboxRow
                key={mealKey(meal)}
                label={`${WEEKDAY_SHORT[isoWeekday(meal.date)]} ${Number(meal.date.slice(8))} · ${MEAL_LABEL[meal.meal]} · ${servingsLabel(servings)}`}
                checked={checked.has(mealKey(meal))}
                onChange={(on) => toggle(mealKey(meal), on)}
              />
            )
          })}
        </div>
      </Card>
      <div className="flex flex-col gap-1 rounded-inner bg-secondary p-3">
        <p className="text-section tabular-nums">{servingsLabel(split.servings)}</p>
        <p className="text-body text-muted-foreground tabular-nums">{locationLabel(split) || 'Sin raciones'}</p>
        <p className="text-label font-normal text-muted-foreground tabular-nums">
          Aguanta {dayCount(proposal.dish.fridgeDays)} en la nevera; lo demás va al congelador.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      {tooFew && (
        <p id="batch-help" className="text-body text-muted-foreground">
          Marca al menos {MIN_BATCH_MEALS} comidas.
        </p>
      )}
      <Button
        type="button"
        disabled={saving || tooFew}
        aria-describedby={tooFew ? 'batch-help' : undefined}
        onClick={() => onSave({ dishId: proposal.dish.id, cookOn, meals: chosen.map(({ date, meal }) => ({ date, meal })) })}
      >
        Guardar tanda
      </Button>
    </div>
  )
}

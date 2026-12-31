import { Card } from '@/components/ui/card'
import type { ChoiceDraft, DraftError, SlotChoice } from '@/lib/dietChoices'
import { MEAL_LABEL, type MealType } from '@/lib/dietLabels'
import { offeredOptions, optionDescription } from '@/lib/dietChoices'
import { slotOrigin, type ChoiceMatch } from '@/lib/dietChoicesMatch'
import { ChoiceRow } from './ChoiceRow'
import { OriginBadge } from './MatchNotice'
import { DroppedNote, PlanBadge } from './PlanNotes'
import type { PlanMarks } from './planMarks'

type LightMealChoicesProps = {
  meal: MealType
  slots: SlotChoice[]
  draft: ChoiceDraft
  error: DraftError | null
  match?: ChoiceMatch | null
  plan?: PlanMarks
  onToggle: (optionId: string, selected: boolean) => void
}

// Desayuno, media mañana o merienda: se marca una opción o varias.
export function LightMealChoices({ meal, slots, draft, error, match = null, plan, onToggle }: LightMealChoicesProps) {
  const onlyDaily = slots.length === 1 && slots[0].slot.week === null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="mt-[18px] text-section">{MEAL_LABEL[meal]}</h2>
      {slots.some(({ slot }) => offeredOptions(slot).length >= 2) && (
        <p className="text-label font-normal text-muted-foreground">
          Las que marques se turnan: un día cada una, en este orden.
        </p>
      )}
      {slots.map(({ slot, label }) => {
        const message = error?.key === slot.id ? error.message : null
        const errorId = `choices-error-${slot.id}`
        return (
          <Card key={slot.id} data-choice-key={slot.id}>
            {plan?.isFromPlan(slot) ? <PlanBadge /> : <OriginBadge origin={slotOrigin(match, slot, draft)} />}
            <fieldset aria-describedby={message ? errorId : undefined}>
              <legend className={onlyDaily ? 'sr-only' : 'pb-1 text-label text-muted-foreground'}>
                <span className="sr-only">{`${MEAL_LABEL[meal]}: `}</span>
                {label}
              </legend>
              {offeredOptions(slot).map((option) => (
                <ChoiceRow
                  key={option.id}
                  type="checkbox"
                  checked={draft.options[option.id] === true}
                  onChange={(selected) => onToggle(option.id, selected)}
                  label={option.name}
                  description={optionDescription(option)}
                  own={option.own}
                />
              ))}
            </fieldset>
            {plan && <DroppedNote dropped={plan.dropped(slot)} />}
            {message && (
              <p id={errorId} role="alert" className="text-body text-destructive">
                {message}
              </p>
            )}
          </Card>
        )
      })}
    </section>
  )
}

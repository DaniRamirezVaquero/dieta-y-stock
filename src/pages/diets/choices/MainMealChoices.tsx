import { useState } from 'react'
import { isNumber, listOf, usePersistedState } from '@/lib/usePersistedState'
import { TriangleAlert } from 'lucide-react'
import { FoldSection } from '@/components/FoldSection'
import { Card } from '@/components/ui/card'
import { mainGroups, mainSlotsByWeek, optionDescription, type ChoiceDraft, type DraftError, type SlotChoice, type WeekChoices } from '@/lib/dietChoices'
import { MEAL_LABEL, WEEKDAY_LABEL } from '@/lib/dietLabels'
import type { DietSlot } from '@/lib/diets'
import { slotOrigin, type ChoiceMatch } from '@/lib/dietChoicesMatch'
import { ChoiceRow } from './ChoiceRow'
import { OriginBadge } from './MatchNotice'
import { DroppedNote, PlanBadge } from './PlanNotes'
import type { PlanMarks } from './planMarks'

type MainMealChoicesProps = {
  dietId: string
  slots: SlotChoice[]
  rotationWeeks: number
  draft: ChoiceDraft
  error: DraftError | null
  match?: ChoiceMatch | null
  plan?: PlanMarks
  // La semana de la rotación que enseña hoy «Plan».
  currentWeek?: number
  onPick: (slot: DietSlot, optionId: string) => void
  onToggle: (optionId: string, selected: boolean) => void
}

type SlotFieldsProps = Pick<MainMealChoicesProps, 'draft' | 'error' | 'match' | 'plan' | 'onPick' | 'onToggle'> & {
  slot: DietSlot
  // Lo que se lee en la cabecera; el prefijo solo lo oyen los lectores (dentro de una semana ya se ve).
  label: string
  hiddenPrefix?: string
}

function SlotFields({ slot, label, hiddenPrefix, draft, error, match = null, plan, onPick, onToggle }: SlotFieldsProps) {
  const message = error?.key === slot.id ? error.message : null
  const errorId = `choices-error-${slot.id}`
  const { radio, own } = mainGroups(slot)
  return (
    <>
      {plan?.isFromPlan(slot) ? <PlanBadge /> : <OriginBadge origin={slotOrigin(match, slot, draft)} />}
      <fieldset aria-describedby={message ? errorId : undefined}>
        <legend className="pb-1 text-label text-muted-foreground">
          {hiddenPrefix && <span className="sr-only">{hiddenPrefix}</span>}
          {`${label} · ${MEAL_LABEL[slot.meal]}`}
        </legend>
        {radio.map((option) => (
          <ChoiceRow
            key={option.id}
            type="radio"
            name={`slot-${slot.id}`}
            checked={draft.options[option.id] === true}
            onChange={() => onPick(slot, option.id)}
            label={option.name}
            description={optionDescription(option)}
            own={option.own}
          />
        ))}
      </fieldset>
      {own.length > 0 && (
        <fieldset className="mt-1 border-t border-border pt-2">
          <legend className="pt-1 text-label text-muted-foreground tabular-nums">
            {`Propias para elegir en el plan (${own.filter((option) => draft.options[option.id]).length} de ${own.length})`}
          </legend>
          {own.map((option) => (
            <ChoiceRow
              key={option.id}
              type="checkbox"
              checked={draft.options[option.id] === true}
              onChange={(selected) => onToggle(option.id, selected)}
              label={option.name}
              description={optionDescription(option)}
              own
            />
          ))}
        </fieldset>
      )}
      {plan && <DroppedNote dropped={plan.dropped(slot)} />}
      {message && (
        <p id={errorId} role="alert" className="text-body text-destructive">
          {message}
        </p>
      )}
    </>
  )
}

// Las comidas sin guardar ya salen marcadas: se dice que es solo una propuesta.
function ProposalNotice({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <p className="flex items-start gap-2.5 rounded-card bg-warning-soft px-3 py-[11px] text-[13.5px] text-warning-foreground">
      <TriangleAlert className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
      <span className="tabular-nums">
        <strong>{count === 1 ? '1 comida sin guardar.' : `${count} comidas sin guardar.`}</strong> Lo marcado es una
        propuesta: se fija con «Guardar opciones».
      </span>
    </p>
  )
}

const dayLabel = (slot: DietSlot): string => (slot.weekday === null ? 'Todos los días' : WEEKDAY_LABEL[slot.weekday])

// Abierta de entrada la semana que enseña «Plan» si tiene algo sin elegir; si no, la primera que lo tenga. Con todo
// elegido, la de «Plan».
function firstOpenWeeks(groups: WeekChoices[], currentWeek?: number): Set<number> {
  const weeks = groups.filter((group) => group.week !== null)
  const current = weeks.find((group) => group.week === currentWeek)
  const first = (current?.pending ? current : weeks.find((group) => group.pending > 0)) ?? current ?? weeks[0]
  return new Set(first?.week ? [first.week] : [])
}

// Qué semanas están desplegadas. Un error en una semana plegada la abre.
function useOpenWeeks(dietId: string, groups: WeekChoices[], error: DraftError | null, currentWeek?: number) {
  // Las semanas abiertas se recuerdan al salir y volver (por dieta).
  const [openList, setOpenList] = usePersistedState<number[]>(`diets:choices:${dietId}:open`, [...firstOpenWeeks(groups, currentWeek)], {
    parse: listOf(isNumber),
  })
  const open = new Set(openList)
  const setOpen = (update: (current: Set<number>) => Set<number>) => setOpenList([...update(new Set(openList))])
  const [seenError, setSeenError] = useState(error)
  if (error !== seenError) {
    setSeenError(error)
    const week = groups.find((group) => group.slots.some(({ slot }) => slot.id === error?.key))?.week
    if (week) setOpen((current) => new Set(current).add(week))
  }
  const toggle = (week: number) =>
    setOpen((current) => {
      const next = new Set(current)
      if (!next.delete(week)) next.add(week)
      return next
    })
  return { open, toggle }
}

// Almuerzos y cenas con alternativa: una por comida. En una dieta de varias semanas, cada semana se pliega.
export function MainMealChoices({ dietId, slots, rotationWeeks, draft, error, match, plan, currentWeek, onPick, onToggle }: MainMealChoicesProps) {
  const groups = mainSlotsByWeek(slots)
  const { open, toggle } = useOpenWeeks(dietId, groups, error, currentWeek)
  if (slots.length === 0) return null
  const shared = { draft, error, match, plan, onPick, onToggle }
  return (
    <section className="flex flex-col gap-2">
      <div className="mt-[18px] flex flex-col gap-1">
        <h2 className="text-section">Almuerzos y cenas con alternativa</h2>
        <p className="text-label font-normal text-muted-foreground">
          Elige una por comida; las demás no saldrán en el plan.
        </p>
      </div>
      <ProposalNotice count={groups.reduce((total, group) => total + group.pending, 0)} />
      {groups.map(({ week, slots: own, pending }) =>
        week === null || rotationWeeks <= 1 ? (
          own.map(({ slot, label }) => (
            <Card key={slot.id} data-choice-key={slot.id}>
              <SlotFields slot={slot} label={label} {...shared} />
            </Card>
          ))
        ) : (
          <FoldSection
            key={week}
            id={`choices-week-${week}`}
            headingLevel="h3"
            title={`Semana ${week}`}
            summary={pending > 0 ? `${pending} sin guardar` : undefined}
            open={open.has(week)}
            onToggle={() => toggle(week)}
          >
            <div className="flex flex-col px-1 pt-1">
              {own.map(({ slot }) => (
                <div key={slot.id} data-choice-key={slot.id} className="border-t border-border pt-3 pb-1">
                  <SlotFields slot={slot} label={dayLabel(slot)} hiddenPrefix={`Semana ${week} · `} {...shared} />
                </div>
              ))}
            </div>
          </FoldSection>
        ),
      )}
    </section>
  )
}

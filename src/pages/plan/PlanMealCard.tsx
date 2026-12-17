import { CalendarCheck, CookingPot, Plus, Repeat, Repeat2 } from 'lucide-react'
import { PersonalChoices, type PersonalChoicesProps } from './PersonalChoices'
import { SECONDARY_ACTION } from './secondaryAction'
import { CheckboxRow } from '@/components/CheckboxRow'
import { ChoiceInput } from '@/components/ChoiceInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { OptionName } from './OptionName'
import { OptionInfoLine } from './OptionInfoLine'
import type { OptionInfo } from '@/lib/planOptionInfo'
import { formatDayInline, formatDayLong } from '@/lib/dates'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { DietOption } from '@/lib/diets'
import { rotates } from '@/lib/planRotation'
import { batchOptOuts, type PlannedMeal } from '@/lib/planResolve'
import type { PlanPerson } from '@/lib/planWeek'

type PlanMealCardProps = {
  meal: PlannedMeal
  people: PlanPerson[]
  // Guardando esta comida: se ignoran los cambios, pero los controles no se desactivan (se perdería el foco).
  busy: boolean
  error: string | null
  onChoose: (meal: PlannedMeal, option: DietOption) => void
  // Opción propia de una persona (null = la de la casa) y «Igual para los dos».
  onChoosePerson: (meal: PlannedMeal, userId: string, option: DietOption | null) => void
  onSameForAll: PersonalChoicesProps['onSameForAll']
  onRestore: PersonalChoicesProps['onRestore']
  // El plato de la tanda de esta comida, si está en una.
  batchDishId?: string
  // En cuántos días de la semana quedaría la opción de esta comida.
  wholeWeekReach: number
  onWholeWeek: (meal: PlannedMeal) => void
  onAway: (meal: PlannedMeal, userId: string, away: boolean) => void
  // Quienes tienen una regla semanal de «fuera» que cubre esta comida (esté marcada o anulada ese día).
  ruleUserIds?: string[]
  // Lo que ha hecho «Para toda la semana» o «Añadir opción» desde esta tarjeta.
  message?: string | null
  onAddOption: (meal: PlannedMeal) => void
  // Cantidades y stock de cada opción de esta comida (`comida|opción`) y quién mira.
  optionInfo?: Map<string, OptionInfo>
  viewerId?: string
}

function OptionChoice({ meal, busy, onChoose, optionInfo, viewerId }: Pick<PlanMealCardProps, 'meal' | 'busy' | 'onChoose' | 'optionInfo' | 'viewerId'>) {
  const { slot, option } = meal
  if (!option) return null
  if (slot.options.length === 1) {
    return (
      <span className="flex flex-col">
        <OptionName option={option} />
        <OptionInfoLine info={optionInfo?.get(`${meal.meal}|${option.id}`)} userId={viewerId} />
      </span>
    )
  }

  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="sr-only">{`${MEAL_LABEL[meal.meal]} del ${formatDayLong(meal.date)}`}</legend>
      {slot.options.map((candidate) => (
        <label key={candidate.id} className="flex min-h-11 items-start gap-3 py-2">
          <ChoiceInput
            type="radio"
            name={`${meal.date}-${meal.meal}`}
            checked={candidate.id === option.id}
            onChange={() => !busy && onChoose(meal, candidate)}
            className="mt-0.5"
          />
          <span className="flex min-w-0 flex-col">
            <OptionName option={candidate} />
            {candidate.description && (
              <span className="text-label font-normal text-muted-foreground">{candidate.description}</span>
            )}
            <OptionInfoLine info={optionInfo?.get(`${meal.meal}|${candidate.id}`)} userId={viewerId} />
          </span>
        </label>
      ))}
      {rotates(slot) && <RotationNote meal={meal} busy={busy} onChoose={onChoose} />}
    </fieldset>
  )
}

// El turno de las comidas ligeras: quién toca hoy y, si se eligió a mano, cómo volver a él.
function RotationNote({ meal, busy, onChoose }: Pick<PlanMealCardProps, 'meal' | 'busy' | 'onChoose'>) {
  const { defaultOption } = meal
  if (meal.isDefault) {
    return (
      <p className="flex items-start gap-2 text-label font-normal text-muted-foreground">
        <Repeat2 className="mt-px size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
        Por turno: hoy toca esta. Si eliges otra, cambia solo este día.
      </p>
    )
  }
  if (!defaultOption || defaultOption.id === meal.option?.id) return null
  return (
    <div className="flex flex-col gap-1">
      <p className="text-label font-normal text-muted-foreground">Elegida para este día.</p>
      <Button
        type="button"
        variant="ghost"
        className="-ml-0.5 gap-2.5 self-start px-0.5 text-primary hover:text-primary"
        aria-label={`Volver al turno: «${defaultOption.name}»`}
        onClick={() => !busy && onChoose(meal, defaultOption)}
      >
        <Repeat2 className="size-5" strokeWidth={1.9} aria-hidden />
        Volver al turno
      </Button>
    </div>
  )
}

// Solo si hay algo que elegir y la opción se puede poner en más de un día.
function WholeWeekButton({ meal, busy, wholeWeekReach, onWholeWeek }: Pick<PlanMealCardProps, 'meal' | 'busy' | 'wholeWeekReach' | 'onWholeWeek'>) {
  const { slot, option } = meal
  if (!option || slot.options.length < 2 || wholeWeekReach < 2) return null
  return (
    <Button
      type="button"
      variant="secondary"
      className="h-11 w-full gap-2"
      aria-label={`Para toda la semana: «${option.name}»`}
      onClick={() => !busy && onWholeWeek(meal)}
    >
      <CalendarCheck className="size-5" strokeWidth={1.9} aria-hidden />
      Para toda la semana
    </Button>
  )
}

function AddOptionButton({ meal, busy, onAddOption }: Pick<PlanMealCardProps, 'meal' | 'busy' | 'onAddOption'>) {
  return (
    <Button
      type="button"
      variant="ghost"
      className={SECONDARY_ACTION}
      data-add-option={`${meal.date}.${meal.meal}`}
      aria-label={`Añadir opción: ${MEAL_LABEL[meal.meal].toLowerCase()} del ${formatDayInline(meal.date)}`}
      onClick={() => !busy && onAddOption(meal)}
    >
      <Plus strokeWidth={1.9} aria-hidden />
      Añadir opción
    </Button>
  )
}

// Quien come en casa una opción sin el plato de la tanda sale de ella ese día.
function BatchNotes({ meal, people, batchDishId }: Pick<PlanMealCardProps, 'meal' | 'people' | 'batchDishId'>) {
  if (!batchDishId) return null
  const out = batchOptOuts(meal, batchDishId)
  return people
    .filter((person) => out.includes(person.userId) && !meal.awayUserIds.includes(person.userId))
    .map((person) => (
      <p key={person.userId} className="flex items-start gap-2 text-label font-normal text-muted-foreground">
        <CookingPot className="mt-px size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
        {person.name} no come de la tanda este día.
      </p>
    ))
}

// De dónde sale el «fuera» y qué hace desmarcarlo: la regla sigue.
function RuleNotes({ meal, people, ruleUserIds }: Pick<PlanMealCardProps, 'meal' | 'people' | 'ruleUserIds'>) {
  return people
    .filter((person) => ruleUserIds?.includes(person.userId))
    .map((person) => (
      <p key={person.userId} className="flex items-start gap-2 text-label font-normal text-muted-foreground">
        <Repeat className="mt-px size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
        {meal.awayUserIds.includes(person.userId)
          ? `${person.name}: fuera por su regla semanal. Si lo desmarcas, cambia solo este día.`
          : `${person.name}: este día come en casa; su regla semanal sigue.`}
      </p>
    ))
}

// Una comida del día: dieta que manda, opción elegida y quién está fuera. Una comida libre no se planifica.
export function PlanMealCard(props: PlanMealCardProps) {
  const { meal, people, busy, error, onChoose, onAway } = props
  return (
    <Card aria-busy={busy}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-section">{MEAL_LABEL[meal.meal]}</h3>
        <div className="flex flex-wrap justify-end gap-1.5">
          {meal.fromPreviousDiet && <Badge>Dieta anterior</Badge>}
          {meal.batchId && (
            <Badge>
              <CookingPot aria-hidden />
              Tanda
            </Badge>
          )}
        </div>
      </div>
      {meal.slot.isFree || !meal.option ? (
        <p className="text-body text-muted-foreground">Comida libre</p>
      ) : (
        <>
          <PersonalChoices
            key={meal.date}
            meal={meal}
            people={people}
            busy={busy}
            onChoosePerson={props.onChoosePerson}
            onSameForAll={props.onSameForAll}
            onRestore={props.onRestore}
            optionInfo={props.optionInfo}
            house={<OptionChoice meal={meal} busy={busy} onChoose={onChoose} optionInfo={props.optionInfo} viewerId={props.viewerId} />}
            addOption={<AddOptionButton meal={meal} busy={busy} onAddOption={props.onAddOption} />}
          >
            <WholeWeekButton meal={meal} busy={busy} wholeWeekReach={props.wholeWeekReach} onWholeWeek={props.onWholeWeek} />
          </PersonalChoices>
          <BatchNotes meal={meal} people={people} batchDishId={props.batchDishId} />
          <p role="status" className="text-body empty:sr-only">
            {props.message}
          </p>
          <div
            role="group"
            aria-label={`Quién está fuera: ${MEAL_LABEL[meal.meal].toLowerCase()} del ${formatDayInline(meal.date)}`}
            className="grid grid-cols-2 gap-2 rounded-inner bg-secondary px-3"
          >
            {people.map((person) => (
              <CheckboxRow
                key={person.userId}
                label={`${person.name} fuera`}
                checked={meal.awayUserIds.includes(person.userId)}
                onChange={(away) => !busy && onAway(meal, person.userId, away)}
              />
            ))}
          </div>
          <RuleNotes meal={meal} people={people} ruleUserIds={props.ruleUserIds} />
        </>
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </Card>
  )
}

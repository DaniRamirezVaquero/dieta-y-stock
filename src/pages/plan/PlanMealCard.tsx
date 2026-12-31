import { ChevronDown, ChevronUp, CookingPot, Plane, Repeat2 } from 'lucide-react'
import { PersonalChoices, type PersonalChoicesProps } from './PersonalChoices'
import { ChoiceInput } from '@/components/ChoiceInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { Card } from '@/components/ui/card'
import { OptionName } from './OptionName'
import { OptionInfoLine } from './OptionInfoLine'
import { LoggedLines } from './LoggedLines'
import type { LoggedLine } from '@/lib/planDone'
import { awaySummary, everyWeekdayText, onlyThisMealText } from './planText'
import type { OptionInfo } from '@/lib/planOptionInfo'
import { formatDayInline, formatDayLong, mondayOf } from '@/lib/dates'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { DietOption } from '@/lib/diets'
import { cn } from '@/lib/utils'
import { rotates } from '@/lib/planRotation'
import { batchOptOuts, type PlannedMeal } from '@/lib/planResolve'
import { planWeekPath } from '@/routes/paths'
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
  // «Come en casa», desde el chip: solo esta comida, con aviso y «Deshacer».
  onEatHome: (meal: PlannedMeal, person: PlanPerson) => void
  // Quienes tienen una regla semanal de «fuera» que cubre esta comida (esté marcada o anulada ese día).
  ruleUserIds?: string[]
  onAddOption: (meal: PlannedMeal) => void
  // Lo que ya se apuntó en «Hoy» (una comida a medias).
  logged?: LoggedLine[]
  // Cantidades y stock de cada opción de esta comida (`comida|opción`).
  optionInfo?: Map<string, OptionInfo>
}

function OptionChoice({
  meal,
  people,
  busy,
  onChoose,
  optionInfo,
  awayTexts,
}: Pick<PlanMealCardProps, 'meal' | 'people' | 'busy' | 'onChoose' | 'optionInfo'> & { awayTexts: Record<string, string> }) {
  const { slot, option } = meal
  if (!option) return null
  if (slot.options.length === 1) {
    return (
      <span className="flex flex-col">
        <OptionName option={option} />
        <OptionInfoLine info={optionInfo?.get(`${meal.meal}|${option.id}`)} people={people} awayUserIds={meal.awayUserIds} awayTexts={awayTexts} />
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
            <OptionInfoLine info={optionInfo?.get(`${meal.meal}|${candidate.id}`)} people={people} awayUserIds={meal.awayUserIds} awayTexts={awayTexts} />
          </span>
        </label>
      ))}
      {rotates(slot) && <RotationNote meal={meal} busy={busy} onChoose={onChoose} />}
    </fieldset>
  )
}

// El turno de las comidas ligeras: cuál toca ese día y, si se eligió a mano, cómo volver a él.
function RotationNote({ meal, busy, onChoose }: Pick<PlanMealCardProps, 'meal' | 'busy' | 'onChoose'>) {
  const { defaultOption } = meal
  if (meal.isDefault) {
    return (
      <p className="flex items-start gap-2 text-label font-normal text-muted-foreground">
        <Repeat2 className="mt-px size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
        Por turno: toca esta. Si eliges otra, cambia solo este día.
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

// El chip de «fuera», solo cuando alguien falta: dice quién y abre el menú para cambiarlo en esta comida. La zona
// táctil es de 44 px aunque la píldora se vea de 32.
const AWAY_CHIP_BUTTON = 'group flex min-h-11 max-w-full items-center outline-none'

function AwayChip({ summary, open, onCard }: { summary: string; open: boolean; onCard: boolean }) {
  const Chevron = open ? ChevronUp : ChevronDown
  return (
    <span
      className={cn(
        'flex min-h-8 min-w-0 items-center gap-1.5 rounded-full px-3 text-label font-[650] text-foreground group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-solid group-focus-visible:outline-ring',
        onCard ? 'bg-card' : 'bg-secondary',
      )}
    >
      <Plane className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
      <span className="min-w-0 truncate">{summary}</span>
      <Chevron className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
    </span>
  )
}

// Una comida del día: dieta que manda, opción elegida y quién está fuera. Una comida libre solo dice quién está fuera.
export function PlanMealCard(props: PlanMealCardProps) {
  const { meal, people, busy, error, onChoose, onAway, onEatHome, logged = [] } = props
  // Quien ya la tiene apuntada no tiene ración por delante ni se le marca «fuera».
  const loggedIds = new Set(logged.map((line) => line.userId))
  const pending = people.filter((person) => !loggedIds.has(person.userId))
  const { slot, option } = meal
  const away = people.filter((person) => meal.awayUserIds.includes(person.userId))
  const present = pending.filter((person) => !meal.awayUserIds.includes(person.userId))
  const byRule = away.filter((person) => props.ruleUserIds?.includes(person.userId))
  const awayTexts = Object.fromEntries(byRule.map((person) => [person.userId, `Fuera ${everyWeekdayText(meal.date)}`]))
  const where = `${MEAL_LABEL[meal.meal].toLowerCase()} del ${formatDayInline(meal.date)}`

  // Nadie come en casa: ni se elige ni se compra.
  const nobody = people.length > 0 && away.length === people.length

  // En el chip: quién vuelve a comer en casa (solo esta comida) y quién más falta.
  const chipItems: RowMenuItem[] = [
    ...away.map((person) => ({
      label: `${person.name} come en casa`,
      hint: onlyThisMealText(meal.meal, meal.date, byRule.includes(person)),
      srName: '',
      onSelect: () => !busy && onEatHome(meal, person),
    })),
    ...(byRule.length > 0
      ? [
          {
            label: `Cambiar «${everyWeekdayText(meal.date)}»`,
            hint: 'Abre «Fuera cada semana».',
            srName: '',
            to: planWeekPath(mondayOf(meal.date), 'reglas'),
          },
        ]
      : []),
    ...present.map((person, index) => ({
      label: `${person.name} también fuera`,
      srName: '',
      separatorBefore: index === 0,
      onSelect: () => !busy && onAway(meal, person.userId, true),
    })),
  ]

  const items: RowMenuItem[] = present.map((person) => ({
    label: `${person.name} fuera`,
    srName: '',
    returnFocus: true,
    onSelect: () => !busy && onAway(meal, person.userId, true),
  }))
  if (!slot.isFree && option) {
    const extra: RowMenuItem[] = []
    if (slot.options.length >= 2 && props.wholeWeekReach >= 2) {
      extra.push({ label: 'Para toda la semana', srName: `«${option.name}»`, onSelect: () => !busy && props.onWholeWeek(meal) })
    }
    extra.push({ label: 'Añadir opción', srName: '', onSelect: () => !busy && props.onAddOption(meal) })
    extra[0].separatorBefore = items.length > 0
    items.push(...extra)
  }

  return (
    <Card aria-busy={busy} className={nobody ? 'bg-secondary shadow-none' : undefined}>
      <div className="-my-1.5 flex items-center justify-between gap-2">
        <h3 className="min-w-0 text-section">{MEAL_LABEL[meal.meal]}</h3>
        <div className="flex flex-wrap items-center justify-end gap-x-1.5">
          {meal.fromPreviousDiet && <Badge>Dieta anterior</Badge>}
          {meal.batchId && (
            <Badge>
              <CookingPot aria-hidden />
              Tanda
            </Badge>
          )}
          {away.length > 0 && (
            <RowMenu
              name=""
              label={`Quién está fuera: ${where}`}
              items={chipItems}
              trigger={{
                className: AWAY_CHIP_BUTTON,
                content: (open) => (
                  <AwayChip
                    open={open}
                    onCard={nobody}
                    summary={awaySummary(
                      people.map((person) => person.name),
                      away.map((person) => person.name),
                    )}
                  />
                ),
              }}
            />
          )}
          {items.length > 0 && (
            <RowMenu
              name=""
              label={`Más acciones: ${where}`}
              items={items}
              triggerProps={{ 'data-add-option': `${meal.date}.${meal.meal}` }}
            />
          )}
        </div>
      </div>
      <LoggedLines lines={logged} people={people} />
      {slot.isFree || !option ? (
        <p className="text-body text-muted-foreground">Comida libre</p>
      ) : nobody ? (
        <>
          <p className="text-body break-words text-muted-foreground">{option.name}</p>
          <p className="text-label font-normal text-muted-foreground">No se planifica ni se compra.</p>
        </>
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
            house={<OptionChoice meal={meal} people={pending} busy={busy} onChoose={onChoose} optionInfo={props.optionInfo} awayTexts={awayTexts} />}
          />
          <BatchNotes meal={meal} people={people} batchDishId={props.batchDishId} />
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

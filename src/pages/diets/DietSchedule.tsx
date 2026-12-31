import { TriangleAlert } from 'lucide-react'
import { Fragment } from 'react'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  MEAL_LABEL,
  MEAL_ORDER,
  WEEKDAY_LABEL,
  WEEKDAY_SHORT,
  type MealType,
  type RotationWeek,
  type Weekday,
} from '@/lib/dietLabels'
import { mainGroups } from '@/lib/dietChoices'
import { isDrinkItem, LIGHT_MEALS } from '@/lib/dietOptions'
import { copySources, dayPhrase, type CopySource, type MissingDay } from '@/lib/dietRepeats'
import { formatItem, type Diet, type DietItem, type DietOption, type DietSlot } from '@/lib/diets'
import { normalizeSearch } from '@/lib/text'
import { dishPath } from '@/routes/paths'
import { CopyDayPanel } from './CopyDayPanel'
import { copyButtonId, type CopyDayState } from './useCopyDay'

const LINK_CLASS = 'inline-flex min-h-11 items-center underline underline-offset-2'

// Si la opción es un solo plato, o empieza por un plato que se llama como ella, su nombre es el
// enlace a ese plato y no se repite debajo; lo demás de la opción sigue en la lista.
function leadDish(option: DietOption): DietItem | null {
  const [first] = option.items
  if (!first?.dishId) return null
  const alone = option.items.filter((item) => !isDrinkItem(item)).length === 1
  return alone || normalizeSearch(first.name) === normalizeSearch(option.name) ? first : null
}

function OptionName({ option, index, lead }: { option: DietOption; index: number; lead: DietItem | null }) {
  return (
    <span className="text-body font-[650]">
      {index > 0 && <span className="font-normal text-muted-foreground">o </span>}
      {lead?.dishId ? (
        <Link to={dishPath(lead.dishId)} className={LINK_CLASS}>
          {option.name}
        </Link>
      ) : (
        option.name
      )}
    </span>
  )
}

// Las opciones que se comen de un bloque. Un almuerzo o cena con varias de la dieta está sin elegir (las propias
// van aparte, como en «Elige tus opciones»); las que se han quitado están descartadas, que no es una tarea pendiente.
function SlotOptions({ slot }: { slot: DietSlot }) {
  const discarded = slot.allOptions.length - slot.options.length
  const pending =
    !slot.isFree &&
    !LIGHT_MEALS.includes(slot.meal) &&
    mainGroups(slot).radio.filter((option) => slot.options.includes(option)).length > 1
  return (
    <div className="flex flex-col items-start gap-1">
      <OptionList options={slot.options} isFree={slot.isFree} />
      {pending && (
        <Badge variant="warning">
          <TriangleAlert strokeWidth={1.9} aria-hidden />
          Sin elegir
        </Badge>
      )}
      {!slot.isFree && discarded > 0 && (
        <p className="text-label font-normal text-muted-foreground tabular-nums">
          {discarded === 1 ? '1 descartada' : `${discarded} descartadas`}
        </p>
      )}
    </div>
  )
}

function OptionList({ options, isFree }: { options: DietOption[]; isFree: boolean }) {
  if (isFree || options.length === 0) return <p className="text-body text-muted-foreground">Comida libre</p>
  return (
    <ul className="flex flex-col gap-2">
      {options.map((option, index) => {
        const lead = leadDish(option)
        const rest = lead ? option.items.slice(1) : option.items
        return (
          <li key={option.id} className="flex flex-col">
            <OptionName option={option} index={index} lead={lead} />
            {rest.length > 0 && (
              <span className="flex flex-wrap items-center gap-x-1 text-label text-muted-foreground">
                {rest.map((item, position) => (
                  <Fragment key={item.id}>
                    {position > 0 && <span aria-hidden>·</span>}
                    {item.dishId ? (
                      <Link to={dishPath(item.dishId)} className={LINK_CLASS}>
                        {formatItem(item)}
                      </Link>
                    ) : (
                      <span>{formatItem(item)}</span>
                    )}
                  </Fragment>
                ))}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

// Un alimento suelto con cantidad y sin papel es la misma cantidad para cada persona (el motor no lo ajusta).
const hasFixedAmounts = (slots: DietSlot[]): boolean =>
  slots.some(
    (slot) =>
      !slot.isFree &&
      slot.options.some((option) =>
        option.items.some((item) => !item.dishId && !item.mainRole && item.amount !== null && !isDrinkItem(item)),
      ),
  )

function DayName({ day }: { day: Weekday | null }) {
  if (!day) return null
  return (
    <>
      <span aria-hidden>{WEEKDAY_SHORT[day]}</span>
      <span className="sr-only">{WEEKDAY_LABEL[day]}</span>
    </>
  )
}

function DailySlot({ slot }: { slot: DietSlot }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-label text-muted-foreground">Todos los días</h3>
      <Card>
        <SlotOptions slot={slot} />
      </Card>
    </div>
  )
}

// Lo que se come en el bloque de origen, para saber qué se va a copiar (una copia no se puede quitar).
function describeSource(slots: DietSlot[], source: CopySource, meal: MealType): string {
  const slot = slots.find((item) => item.meal === meal && item.week === source.week && item.weekday === source.weekday)
  if (!slot || slot.isFree || slot.options.length === 0) return 'Comida libre'
  return slot.options.map((option) => option.name).join(' o ')
}

// Un día sin esta comida: se puede rellenar copiando otro.
function MissingRow({ diet, day, meal, copy }: { diet: Diet; day: MissingDay; meal: MealType; copy: CopyDayState }) {
  const showWeek = diet.rotationWeeks > 1
  const target = { week: day.week, weekday: day.weekday, meal }
  const isOpen = copy.target?.meal === meal && copy.target.week === day.week && copy.target.weekday === day.weekday
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <span className="w-9 shrink-0 text-label">
          <DayName day={day.weekday} />
        </span>
        <p className="min-w-0 flex-1 text-body text-muted-foreground">Sin {MEAL_LABEL[meal].toLowerCase()}</p>
        {!isOpen && (
          <Button
            id={copyButtonId(target)}
            type="button"
            variant="outline"
            disabled={copy.busy}
            aria-label={`Copiar de otro día al ${dayPhrase(day.week, day.weekday, showWeek)}`}
            onClick={() => copy.open(target)}
          >
            Copiar de…
          </Button>
        )}
      </div>
      {isOpen && (
        <CopyDayPanel
          target={day}
          sources={copySources(diet.slots, day)}
          showWeek={showWeek}
          describeMeal={(source, sourceMeal) => describeSource(diet.slots, source, sourceMeal)}
          busy={copy.busy}
          error={copy.error}
          onCopy={(source, meals) => void copy.copy(source, meals)}
          onCancel={copy.cancel}
        />
      )}
    </div>
  )
}

type WeekCardProps = { diet: Diet; meal: MealType; week: RotationWeek; isCurrent: boolean; copy: CopyDayState }

function WeekCard({ diet, meal, week, isCurrent, copy }: WeekCardProps) {
  const slots = diet.slots.filter((slot) => slot.meal === meal && slot.week === week)
  const missing = copy.missing.filter((day) => day.week === week && day.meals.includes(meal))
  // Los días con la comida y los que no la tienen, en el orden de la semana.
  const rows = [
    ...slots.map((slot) => ({ weekday: slot.weekday ?? 1, slot, day: null })),
    ...missing.map((day) => ({ weekday: day.weekday, slot: null, day })),
  ].sort((a, b) => a.weekday - b.weekday)
  return (
    <div className="flex flex-col gap-2">
      {diet.rotationWeeks > 1 && (
        <h3 className="flex items-center gap-2 text-label text-muted-foreground">
          Semana {week}
          {isCurrent && <Badge className="bg-primary text-primary-foreground">Esta semana</Badge>}
        </h3>
      )}
      <Card className="gap-3">
        {rows.map(({ weekday, slot, day }) => (
          <div key={weekday} className="border-t border-border pt-3 first:border-t-0 first:pt-0">
            {slot && (
              <div className="flex gap-3">
                <span className="w-9 shrink-0 pt-0.5 text-label">
                  <DayName day={slot.weekday} />
                </span>
                <div className="min-w-0 flex-1">
                  <SlotOptions slot={slot} />
                </div>
              </div>
            )}
            {day && <MissingRow diet={diet} day={day} meal={meal} copy={copy} />}
          </div>
        ))}
      </Card>
    </div>
  )
}

type DietScheduleProps = {
  diet: Diet
  // La semana de rotación en curso, solo si es la dieta vigente.
  currentWeek: RotationWeek | null
  copy: CopyDayState
}

export function DietSchedule({ diet, currentWeek, copy }: DietScheduleProps) {
  return (
    <div className="flex flex-col gap-5">
      {MEAL_ORDER.map((meal) => {
        const slots = diet.slots.filter((slot) => slot.meal === meal)
        if (slots.length === 0) return null
        const daily = slots.filter((slot) => slot.week === null)
        const weeks = [
          ...new Set([
            ...slots.flatMap((slot) => (slot.week === null ? [] : [slot.week])),
            ...copy.missing.flatMap((day) => (day.meals.includes(meal) ? [day.week] : [])),
          ]),
        ].sort()
        return (
          <section key={meal} className="flex flex-col gap-2">
            <h2 className="text-section">{MEAL_LABEL[meal]}</h2>
            {meal === 'breakfast' && hasFixedAmounts(slots) && (
              <p className="text-label font-normal text-muted-foreground">
                Las cantidades fijas son iguales para todos; la diferencia se ajusta en almuerzo y cena.
              </p>
            )}
            {daily.map((slot) => (
              <DailySlot key={slot.id} slot={slot} />
            ))}
            {weeks.map((week) => (
              <WeekCard key={week} diet={diet} meal={meal} week={week} isCurrent={currentWeek === week} copy={copy} />
            ))}
          </section>
        )
      })}
    </div>
  )
}

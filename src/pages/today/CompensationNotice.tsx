import { Feather, TriangleAlert, Undo2 } from 'lucide-react'
import type { Ref } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { remainingKcal, type CompensatedMeal, type Compensation } from '@/lib/compensation'
import { applyCompensation } from '@/lib/compensationApply'
import { projectedDay } from '@/lib/dayProjection'
import type { Catalog } from '@/lib/dayPortions'
import type { DayPerson, DayView } from '@/lib/dayView'
import { formatDecimal } from '@/lib/decimal'
import { mealWithArticle } from '@/lib/dietLabels'
import { withAutoAway } from '@/lib/mealAutoAway'
import type { MealTimes } from '@/lib/mealSchedule'
import { proteinLow } from '@/lib/proteinForecast'
import { targetFit } from '@/lib/targetTolerance'
import { cn } from '@/lib/utils'
import { lightenedSummary, lineUnits, mealHeading } from './compensationView'
import { Quantity } from './Quantity'
import type { CompensationActions } from './useCompensation'

// Desde cuántas comidas el aviso dice el número («las 3 comidas»).
const COUNTED_MEALS = 3

type Props = {
  compensation: CompensationActions
  view: DayView
  person: DayPerson
  date: string
  now: Date
  times: MealTimes
  // Nombres de las demás personas a la vista («Casa»): su comida no cambia.
  others: string[]
  onRejected: () => void
  ref?: Ref<HTMLDivElement>
}

const kcal = (value: number) => formatDecimal(value, 0)

function BeforeAmount({ catalog, foodId, grams }: { catalog: Catalog; foodId: string; grams: number }) {
  const { units, unitName } = lineUnits(catalog, foodId, grams)
  return (
    <span className="text-label font-normal whitespace-nowrap tabular-nums text-muted-foreground">
      antes{' '}
      <s className="decoration-[1.5px]">
        <Quantity grams={grams} units={units} unitName={unitName} plain />
      </s>
    </span>
  )
}

function OfferedMeal({ meal, person, catalog, times, date }: { meal: CompensatedMeal; person: DayPerson; catalog: Catalog; times: MealTimes; date: string }) {
  const name = person.menu.find((item) => item.meal === meal.meal)?.option?.name
  return (
    <li className="flex flex-col gap-1 border-b border-border py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-label tabular-nums text-muted-foreground">{mealHeading(meal.meal, times, date)}</span>
        <span className="text-label font-normal whitespace-nowrap tabular-nums text-muted-foreground">
          {kcal(meal.before.kcal)} <span aria-label="pasa a">→</span> <b className="font-bold text-foreground">{kcal(meal.after.kcal)} kcal</b>
        </span>
      </div>
      <span
        className={cn(
          'text-body break-words',
          !meal.light && 'font-[650]',
          (meal.dropped || meal.light) && 'text-muted-foreground line-through decoration-[1.5px]',
        )}
      >
        {name}
      </span>
      {meal.dropped && <Badge>Se quita entera</Badge>}
      {meal.light && <span className="text-body font-[650]">Cena ligera</span>}
      {meal.light?.items.map((item) => {
        const { units, unitName } = lineUnits(catalog, item.foodId, item.grams)
        return (
          <div key={item.foodId} className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="min-w-0 text-body break-words">{catalog.foods.get(item.foodId)?.name}</span>
            <span className="ml-auto">
              <Quantity grams={item.grams} units={units} unitName={unitName} />
            </span>
          </div>
        )
      })}
      {meal.lines.map((line) => {
        const { units, unitName } = lineUnits(catalog, line.foodId, line.grams)
        return (
          <div key={`${line.ingredientId}:${line.foodId}`} className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="min-w-0 text-body break-words">{catalog.foods.get(line.foodId)?.name}</span>
            <span className="ml-auto flex items-baseline gap-2">
              <BeforeAmount catalog={catalog} foodId={line.foodId} grams={line.fromGrams} />
              <Quantity grams={line.grams} units={units} unitName={unitName} />
            </span>
          </div>
        )
      })}
    </li>
  )
}

function Offer({ offer, compensation, view, person, date, now, times, onRejected }: Props & { offer: Compensation }) {
  const { userId, displayName } = person.member
  const confirmations = withAutoAway(view, date, now)
  const saved = offer.meals.reduce((sum, meal) => sum + meal.before.protein - meal.after.protein, 0)
  const protein = projectedDay(view, person, confirmations, date).protein - saved
  const targetProtein = person.status.status === 'ready' ? person.status.target.proteinG : 0
  // El aviso de proteína se calcula sobre el día ya aligerado (el batido no se reduce antes que el plato).
  const after = applyCompensation(view, date, offer)
  const low = proteinLow(after, confirmations, date, now, userId)
  const fits = targetFit(offer.afterKcal, offer.targetKcal) !== 'above'
  const count = offer.meals.length
  const many = count >= COUNTED_MEALS
  const light = offer.meals.some((meal) => meal.light)
  const intro = light
    ? 'Aligerar no basta, así que la cena pasa a una ligera con lo que hay en casa:'
    : !fits
      ? 'Aligerar lo que queda no llega a cuadrarlo, pero lo acerca:'
      : many
        ? `Puedes aligerar las ${count} comidas que quedan:`
        : 'Puedes aligerar lo que queda:'
  const action = light ? 'Aligerar y cenar ligero' : many ? `Aligerar las ${count} comidas` : 'Aligerar lo que queda'
  return (
    <div className="flex flex-col gap-2.5 rounded-card bg-warning-soft p-3 text-warning-foreground">
      <p className="flex items-start gap-2 text-body">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
        <span className="min-w-0 break-words tabular-nums">
          <strong className="font-bold">
            {displayName}, hoy vas a pasarte ~{kcal(offer.forecastKcal - offer.targetKcal)} kcal
          </strong>{' '}
          (acabarías en {kcal(offer.forecastKcal)}; objetivo {kcal(offer.targetKcal)}). {intro}
        </span>
      </p>
      <div className="rounded-inner bg-card px-3 py-0.5 text-foreground">
        <ul>
          {offer.meals.map((meal) => (
            <OfferedMeal key={meal.meal} meal={meal} person={person} catalog={view.catalog} times={times} date={date} />
          ))}
        </ul>
        <div className="flex items-baseline justify-between gap-3 py-2.5">
          <span className="text-body font-[650]">El día queda en</span>
          <span className="flex flex-col items-end gap-0.5 text-right tabular-nums">
            <span className="text-quantity whitespace-nowrap">
              {kcal(offer.afterKcal)}
              <small className="text-label font-normal text-muted-foreground"> kcal</small>
            </span>
            <span className="text-label font-normal text-muted-foreground">
              {fits ? `objetivo ${kcal(offer.targetKcal)}` : `~${kcal(remainingKcal(offer))} por encima de ${kcal(offer.targetKcal)}`}
            </span>
            <span className="text-label font-normal text-muted-foreground">
              proteína {low ? '~' : ''}
              {kcal(low ? low.forecastG : protein)} de {kcal(targetProtein)} g
            </span>
          </span>
        </div>
      </div>
      {low && (
        <p className="text-body">
          Te faltarían ~{kcal(low.targetG - low.forecastG)} g de proteína.
          {low.dose && ` Si aligeras, podrás añadir el batido en ${mealWithArticle(low.meal)}.`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11 flex-auto" disabled={compensation.busy} onClick={() => void compensation.accept()}>
          {action}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 text-foreground"
          disabled={compensation.busy}
          onClick={async () => {
            if (await compensation.reject()) onRejected()
          }}
        >
          Hoy no
        </Button>
      </div>
    </div>
  )
}

// Ya respondido: cómo queda el día y, si se puede, «Deshacer».
function Status({ compensation, view, person, date, now, others }: Props) {
  const { accepted, uncompensatedKcal, undoable, noLongerNeeded } = compensation
  const forecast = projectedDay(view, person, withAutoAway(view, date, now), date).kcal
  const summary = accepted ? lightenedSummary(accepted, view.catalog) : null
  const shared = others.length > 0
  let title = `${shared ? 'Tu día' : 'El día'} queda en ~${kcal(forecast)} kcal`
  let text = summary ? `${summary}.` : ''
  if (shared) text = `${text} Lo de ${others.join(' y ')} no cambia.`
  if (uncompensatedKcal > 0) {
    title = `Quedan ~${kcal(uncompensatedKcal)} kcal sin compensar`
    text = summary
      ? `${summary}, el día queda en ~${kcal(forecast)}. Mañana sigues con tu plan normal.`
      : 'No hay nada más que aligerar. Mañana sigues con tu plan normal.'
  }
  if (noLongerNeeded) text = 'Ya no hace falta aligerar: puedes deshacerlo.'
  return (
    <div className="flex items-center gap-2 rounded-card bg-secondary py-2 pr-1.5 pl-3 dark:ring-1 dark:ring-border">
      <Feather className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
      <p className="min-w-0 flex-1 py-1 text-body break-words tabular-nums">
        <strong className="font-bold">{title}</strong>
        <span className="block text-muted-foreground">{text}</span>
      </p>
      {undoable.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 shrink-0 px-2.5 text-primary"
          disabled={compensation.busy}
          onClick={() => void compensation.undoAll()}
        >
          <Undo2 strokeWidth={1.9} aria-hidden />
          Deshacer
        </Button>
      )}
    </div>
  )
}

// El aviso de «Hoy» sobre lo que queda del día: la propuesta, o lo ya aceptado. La región viva está siempre montada.
export function CompensationNotice(props: Props) {
  const { compensation, ref } = props
  const { offer, accepted, uncompensatedKcal, error } = compensation
  return (
    <div ref={ref} tabIndex={-1} role="status" className="flex flex-col gap-2 outline-none empty:hidden">
      {offer ? <Offer {...props} offer={offer} /> : (accepted || uncompensatedKcal > 0) && <Status {...props} />}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

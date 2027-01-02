import { ChevronRight, Feather, Flame, Undo2, UtensilsCrossed } from 'lucide-react'
import { useRef, useState, type ReactNode, type Ref } from 'react'
import { Appear } from '@/components/Appear'
import { Notice } from '@/components/Notice'
import { SwapContent } from '@/components/SwapContent'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { remainingKcal, type CompensatedMeal, type Compensation } from '@/lib/compensation'
import { applyCompensation, type LightDinner } from '@/lib/compensationApply'
import { projectedDay } from '@/lib/dayProjection'
import type { Catalog } from '@/lib/dayPortions'
import type { DayPerson, DayView } from '@/lib/dayView'
import { formatDecimal } from '@/lib/decimal'
import { mealWithArticle } from '@/lib/dietLabels'
import { withAutoAway } from '@/lib/mealAutoAway'
import type { MealTimes } from '@/lib/mealSchedule'
import { dinnerView } from '@/lib/lightDinner'
import { proteinLow } from '@/lib/proteinForecast'
import { targetFit } from '@/lib/targetTolerance'
import { cn } from '@/lib/utils'
import { lightenedSummary, lineUnits, mealHeading } from './compensationView'
import { LightDinnerSheet } from './LightDinnerSheet'
import { Quantity } from './Quantity'
import type { CompensationActions } from './useCompensation'
import { useLightChoice, type LightChoice } from './useLightChoice'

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
const SAVE_DINNER_FAILED = 'No se ha podido guardar la cena. Sigue elegida: comprueba la conexión y vuelve a intentarlo.'

// Cómo queda el día con una propuesta: la proteína, con el mismo aviso que se vería con ella aplicada.
function dayWith(offer: Compensation, view: DayView, person: DayPerson, date: string, now: Date) {
  const confirmations = withAutoAway(view, date, now)
  const saved = offer.meals.reduce((sum, meal) => sum + meal.before.protein - meal.after.protein, 0)
  // El aviso de proteína se calcula sobre el día ya aligerado (el batido no se reduce antes que el plato).
  const low = proteinLow(applyCompensation(view, date, offer), confirmations, date, now, person.member.userId)
  return {
    low,
    protein: low ? low.forecastG : projectedDay(view, person, confirmations, date).protein - saved,
    targetProtein: person.status.status === 'ready' ? person.status.target.proteinG : 0,
  }
}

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

type OfferedProps = {
  meal: CompensatedMeal
  person: DayPerson
  catalog: Catalog
  times: MealTimes
  date: string
  edited: boolean
  onChooseDinner: () => void
  chooseRef: Ref<HTMLButtonElement>
}

function OfferedMeal({ meal, person, catalog, times, date, edited, onChooseDinner, chooseRef }: OfferedProps) {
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
      {meal.dropped && <Badge className="bg-card">Se quita entera</Badge>}
      {meal.light && (
        <>
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge className="bg-card">Cena ligera</Badge>
            {edited && <span className="text-label text-primary">Cambiada por ti</span>}
          </span>
          <span className="text-body font-[650] break-words">{meal.light.name}</span>
        </>
      )}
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
      {meal.light && (
        <Button
          ref={chooseRef}
          type="button"
          variant="outline"
          className="mt-1.5 h-auto min-h-11 w-full justify-between py-2 whitespace-normal"
          onClick={onChooseDinner}
        >
          Elegir otra cena ligera
          <ChevronRight strokeWidth={1.9} aria-hidden />
        </Button>
      )}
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

type OfferProps = Props & {
  offer: Compensation
  choice: LightChoice
  failed: boolean
  onFailed: (failed: boolean) => void
  onChooseDinner: () => void
  chooseRef: Ref<HTMLButtonElement>
}

function OfferBody({ offer, choice, failed, onFailed, onChooseDinner, chooseRef, compensation, view, person, date, now, times, onRejected }: OfferProps) {
  const { low, protein, targetProtein } = dayWith(offer, view, person, date, now)
  const fits = targetFit(offer.afterKcal, offer.targetKcal) !== 'above'
  const many = offer.meals.length >= COUNTED_MEALS
  const light = offer.meals.some((meal) => meal.light)
  const action = light ? 'Aligerar y cenar ligero' : many ? `Aligerar las ${offer.meals.length} comidas` : 'Aligerar lo que queda'
  return (
    <div className="flex flex-col gap-3 pt-3">
      <div className="rounded-inner bg-secondary px-2.5 py-0.5">
        <ul>
          {offer.meals.map((meal) => (
            <OfferedMeal
              key={meal.meal}
              meal={meal}
              person={person}
              catalog={view.catalog}
              times={times}
              date={date}
              edited={choice.selected?.edited ?? false}
              onChooseDinner={onChooseDinner}
              chooseRef={chooseRef}
            />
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
              {kcal(protein)} de {kcal(targetProtein)} g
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
      {choice.none && view.reserved && !light && (
        <Notice
          icon={UtensilsCrossed}
          level="note"
          title="Hoy no hay cena ligera"
          detail="Lo que hay en casa está guardado para las comidas de aquí a la compra del lunes."
        />
      )}
      {failed && (
        <p role="alert" className="text-body text-destructive">
          {SAVE_DINNER_FAILED}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="tinted"
          className="min-h-11 flex-auto"
          disabled={compensation.busy}
          onClick={async () => {
            onFailed(false)
            const ok = await compensation.accept(offer)
            onFailed(!ok && light)
          }}
        >
          {action}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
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

// Lo que la propuesta dice arriba: cuánto sobra y lo que tiene de particular.
function offerText(offer: Compensation): { title: string; detail: string } {
  const count = offer.meals.length
  // Lo corriente ya lo dicen la lista y el botón.
  const intro = offer.meals.some((meal) => meal.light)
    ? ' Aligerar no basta, así que la cena pasa a una ligera con lo que hay en casa:'
    : targetFit(offer.afterKcal, offer.targetKcal) === 'above'
      ? ' Aligerar lo que queda no llega a cuadrarlo, pero lo acerca:'
      : count >= COUNTED_MEALS
        ? ` Puedes aligerar las ${count} comidas que quedan:`
        : ''
  return {
    title: `Hoy vas a pasarte ~${kcal(offer.forecastKcal - offer.targetKcal)} kcal`,
    detail: `Acabarías en ${kcal(offer.forecastKcal)} y tu objetivo es ${kcal(offer.targetKcal)}.${intro}`,
  }
}

// Ya respondido: cómo queda el día.
function statusText({ compensation, view, person, date, now, others }: Props): { title: string; detail: string } {
  const { accepted, uncompensatedKcal, noLongerNeeded } = compensation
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
  return { title, detail: text }
}

// La llama se funde y la pluma cae en su círculo (issue 461).
function LightMark({ lit }: { lit: boolean }) {
  return (
    <span className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-card text-muted-foreground">
      <span
        className={cn(
          'absolute inset-0 flex items-center justify-center bg-warning-soft text-warning [transition:opacity_200ms_ease-out] motion-reduce:[transition:none]',
          lit && 'opacity-0',
        )}
      >
        <Flame className="size-5" strokeWidth={1.9} aria-hidden />
      </span>
      <span
        className={cn(
          'flex motion-reduce:[transition:none]',
          lit
            ? '[transition:opacity_200ms_ease-out_80ms,translate_520ms_var(--ease-enter)_80ms,rotate_520ms_var(--ease-enter)_80ms]'
            : 'opacity-0 [transition:opacity_100ms_ease-out,translate_0ms_100ms,rotate_0ms_100ms] motion-safe:-translate-y-4 motion-safe:-rotate-50',
        )}
      >
        <Feather className="size-5" strokeWidth={1.9} aria-hidden />
      </span>
    </span>
  )
}

function Text({ title, detail }: { title: ReactNode; detail: ReactNode }) {
  return (
    <span className="flex min-h-9 min-w-0 flex-1 flex-col justify-center gap-px tabular-nums">
      <span className="text-body leading-snug font-[650] break-words text-foreground">{title}</span>
      {detail && <span className="text-label font-normal break-words text-muted-foreground">{detail}</span>}
    </span>
  )
}

// La propuesta y el resultado son la misma tarjeta: el texto cambia en su hueco y la lista se pliega (issue 461).
function Card({ offer, children, ...props }: Props & { offer: Compensation | null; children: ReactNode }) {
  const { compensation } = props
  const { title, detail } = offer ? offerText(offer) : statusText(props)
  return (
    <div
      className={cn(
        'flex flex-col rounded-card p-3.5 text-foreground dark:ring-1 dark:ring-border',
        '[transition:background-color_300ms_ease-out,box-shadow_300ms_ease-out] motion-reduce:[transition:background-color_150ms_ease-out]',
        offer ? 'bg-card shadow-recipiente' : 'bg-secondary',
      )}
    >
      <div className="flex items-start gap-2.5">
        <LightMark lit={!offer} />
        <div className="min-w-0 flex-1">
          <SwapContent swapKey={offer ? 'offer' : 'status'}>
            {offer ? (
              <span className="flex">
                <Text title={title} detail={detail} />
              </span>
            ) : (
              <span className="-mr-2 flex items-center gap-2">
                <Text title={title} detail={detail} />
                {compensation.undoable.length > 0 && (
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
              </span>
            )}
          </SwapContent>
        </div>
      </div>
      <Appear show={offer !== null} long>
        {children}
      </Appear>
    </div>
  )
}

// El aviso de «Hoy» sobre lo que queda del día: la propuesta, o lo ya aceptado. La región viva está siempre montada y
// solo dice qué hay, sin leer la lista entera.
export function CompensationNotice(props: Props) {
  const { compensation, view, person, date, now, ref } = props
  const { accepted, uncompensatedKcal, error } = compensation
  const choice = useLightChoice(view, person.member.userId, date, now, compensation.offer)
  const { offer } = choice
  const [choosing, setChoosing] = useState(false)
  const [failed, setFailed] = useState(false)
  const chooseButton = useRef<HTMLButtonElement>(null)
  const answered = !offer && (accepted !== null || uncompensatedKcal > 0)
  const announcement = offer
    ? 'Hay una propuesta para aligerar lo que queda.'
    : accepted
      ? 'Comidas aligeradas.'
      : uncompensatedKcal > 0
        ? 'No se puede compensar todo el exceso.'
        : ''
  return (
    <div
      ref={ref}
      tabIndex={-1}
      // Sin nada que enseñar no ocupa hueco, pero la región viva sigue montada.
      className={offer || answered || error ? 'flex scroll-mt-[calc(var(--notice-top)+56px)] flex-col gap-2 outline-none' : 'sr-only'}
    >
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {/* Con «Hoy no» se va sin más; si al recargar ya no hay nada que decir, se pliega. */}
      {compensation.record?.choice !== 'rejected' && (
        <Appear show={Boolean(offer) || answered} slow shadow>
          <Card {...props} offer={offer ?? null}>
            {offer && (
              <OfferBody
                {...props}
                offer={offer}
                choice={choice}
                failed={failed}
                onFailed={setFailed}
                onChooseDinner={() => setChoosing(true)}
                chooseRef={chooseButton}
              />
            )}
          </Card>
        </Appear>
      )}
      {choosing && (
        <LightDinnerSheet
          open
          onClose={() => {
            setChoosing(false)
            // Al desmontarse, Radix no llega a devolver el foco.
            requestAnimationFrame(() => chooseButton.current?.focus())
          }}
          // Con las reservas en camino todavía no hay entre qué elegir.
          choice={view.reserved === null ? null : choice}
          view={dinnerView(view, person)}
          dayAfter={(dinner: LightDinner) => {
            const chosen = choice.compose(dinner)
            if (!chosen) return null
            const { protein, targetProtein } = dayWith(chosen, view, person, date, now)
            return { kcal: chosen.afterKcal, targetKcal: chosen.targetKcal, protein, targetProtein }
          }}
          onCloseFocus={() => chooseButton.current?.focus()}
        />
      )}
      {error && !(offer && failed) && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

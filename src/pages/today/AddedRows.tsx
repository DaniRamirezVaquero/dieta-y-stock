import { GlassWater, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { todayISO } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { SHORTFALL_SHOW_G } from '@/lib/dayPortions'
import { isShakeMeal, type Catalog } from '@/lib/dayPortions'
import type { DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { Food } from '@/lib/foods'
import { roundToQuarter } from '@/lib/fractions'
import { additionsOf, hasShakeOn } from '@/lib/mealAdditionsView'
import type { MealAddition } from '@/lib/mealAdditions'
import type { AddedItem } from '@/lib/mealDetail'
import type { MealConfirmation } from '@/lib/mealLogs'
import { expectedProtein, proteinLow } from '@/lib/proteinForecast'
import { shakeChoices } from '@/lib/shakeChoices'
import { belowProteinTarget } from '@/lib/targetTolerance'
import { Quantity } from './Quantity'
import { ShakeChoiceButtons } from './ShakeChoiceButtons'
import { doseText, type AdditionApi } from './useAdditions'
import type { DayPerson } from './useDayPortions'

// Gramos de lo añadido, en unidades de ración si el alimento las tiene (cacitos, huevos).
function amountOf(food: Food | undefined, grams: number) {
  const unit = food?.units.find((item) => item.id === food.portionUnitId)
  return unit ? { grams, units: roundToQuarter(grams / unit.grams), unitName: unit.name } : { grams, units: null, unitName: null }
}

// `shakeAction`: lo que va bajo la fila del batido («Mover a la merienda»).
// `missingWithout`: proteína que faltaría sin el batido añadido (mejora 81).
type RowsProps = {
  person: DayPerson
  meal: MealType
  catalog: Catalog
  additions: AdditionApi
  shakeAction?: ReactNode
  missingWithout?: (addition: MealAddition) => number | null
  // Mejora 80: la dosis que la propuesta daría ahora para un batido propuesto.
  recalculate?: (addition: MealAddition) => { grams: number | null } | null
  // Solo el batido o todo menos él: el batido va en su propio hueco, que se abre y se recoge.
  only?: 'shake' | 'others'
  // Issue 364: cambiar entre acompañar y sustituir a la comida, y la cifra del batido mientras cuenta.
  swapItem?: RowMenuItem | null
  shakeGrams?: number
}

// Lo que se ha añadido a esta comida, fila a fila, con «⋯ › Quitar» (solo mientras la persona no la haya confirmado).
export function AddedRows({ person, meal, catalog, additions, shakeAction, missingWithout, recalculate, only, swapItem, shakeGrams }: RowsProps) {
  const { displayName } = person.member
  return additionsOf(person, meal).filter((item) => !only || (item.kind === 'shake') === (only === 'shake')).map((addition) => {
    const food = catalog.foods.get(addition.foodId)
    const isShake = addition.kind === 'shake'
    const name = isShake ? 'Batido' : (food?.name ?? 'Alimento')
    // Mejora 81: la acción se nombra por lo que pasa de verdad al quitar: el motor pone su comodín (con su dosis) o no
    // queda batido.
    const without = person.portions?.shakeWithoutAddition
    const left = isShake ? (without !== undefined ? without : (person.portions?.shake ?? null)) : null
    const replaces = left !== null
    const missing = isShake && !replaces ? (missingWithout?.(addition) ?? 0) : 0
    const recalc = isShake && addition.proposed ? (recalculate?.(addition) ?? null) : null
    const removeLabel = !isShake
      ? 'Quitar'
      : replaces
        ? `Volver a la dosis del plan, ${formatDecimal(left.grams, 0)} g`
        : missing >= SHORTFALL_SHOW_G
          ? `Quitar batido añadido, faltarán ${formatDecimal(missing, 0)} g de proteína`
          : 'Quitar batido añadido'
    // El batido que sustituye a la comida no se suma a nada: sin «+».
    const alone = person.portions?.meals[meal]?.replacedByShake
    return (
      <div key={addition.id}>
        {/* El «⋯» va antes de la cantidad para que esta quede a la derecha, alineada con las demás líneas. */}
        <div className="flex items-center gap-1">
          <span className="flex min-w-0 flex-1 items-center gap-1 text-body">
            {isShake ? <ShakeGlass /> : null}
            <span className={isShake ? 'whitespace-nowrap' : 'min-w-0 break-words'}>
              {isShake ? (alone ? 'Batido' : '+ Batido') : `+ ${name}`}
            </span>
          </span>
          <RowMenu
            name={name}
            label={`Opciones de ${name}`}
            items={[
              ...(isShake && addition.proposed && recalc && recalc.grams !== null
                ? [
                    {
                      label: `Recalcular a ${formatDecimal(recalc.grams, 0)} g`,
                      srName: '',
                      onSelect: () => additions.resize({ name: displayName, meal }, addition, recalc.grams as number),
                    },
                  ]
                : []),
              ...(isShake && swapItem ? [swapItem] : []),
              {
                label: removeLabel,
                onSelect: () => additions.remove({ name: displayName, meal }, addition, name),
                destructive: !replaces,
              },
            ]}
          />
          {/* El batido va siempre en gramos. */}
          <Quantity {...amountOf(isShake ? undefined : food, isShake ? (shakeGrams ?? addition.grams) : addition.grams)} />
        </div>
        {isShake && shakeAction && <div className="flex flex-col">{shakeAction}</div>}
      </div>
    )
  })
}

type LoggedProps = {
  items: Pick<AddedItem, 'key' | 'foodId' | 'grams'>[]
  catalog: Catalog
  shakeFoodId: string | null
  // El batido sustituyó a la comida: sin «+».
  alone?: boolean
}

// Lo añadido que se comió (al plan, o al confirmar con «+ Añadir» o «Cambiar»): ya está registrado, así que no lleva menú.
export function LoggedAddedRows({ items, catalog, shakeFoodId, alone }: LoggedProps) {
  return items.map((item) => {
    const food = catalog.foods.get(item.foodId)
    const isShake = item.foodId === shakeFoodId
    return (
      <div key={item.key} className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 items-center gap-1 text-body">
          {isShake ? <GlassWater className="size-4 shrink-0 self-center" strokeWidth={1.9} aria-hidden /> : null}
          <span className={isShake ? 'whitespace-nowrap' : 'min-w-0 break-words'}>
            {isShake ? (alone ? 'Batido' : '+ Batido') : `+ ${food?.name ?? 'Alimento'}`}
          </span>
        </span>
        <Quantity {...amountOf(isShake ? undefined : food, item.grams)} />
      </div>
    )
  })
}

type ButtonProps = {
  view: DayView
  person: DayPerson
  meal: MealType
  confirmations: MealConfirmation[]
  date: string
  now: Date
  additions: AdditionApi
  mine?: boolean
}

// ¿Se puede añadir un batido a esta comida? Solo a media mañana o a la merienda (fase 46), con el batido activado, sin
// otro ya hoy y con la comida aún por hacer en casa.
function canAddShake(view: DayView, person: DayPerson, meal: MealType, confirmations: MealConfirmation[], date: string): boolean {
  const { profile } = person
  const entry = person.menu.find((item) => item.meal === meal)
  if (!isShakeMeal(meal) || !profile?.shakeEnabled || !profile.shakeFoodId || !entry || entry.isFree || entry.option === null) return false
  const pending = !person.awayMeals.includes(meal) && !confirmations.some((item) => item.date === date && item.meal === meal && item.logs.some((log) => log.userId === person.member.userId))
  const hasMeals = person.portions?.meals[meal] !== undefined
  return pending && hasMeals && !hasShakeOn(person, confirmations) && view.catalog.foods.has(profile.shakeFoodId)
}

// «Añadir batido» (fase 36 C): solo si el día no llega al objetivo de proteína (ofrecido de más se lee como
// recomendación). Con las dos formas posibles (issue 364), los dos botones; si no, «Batido · 25 g» y el lector oye la
// acción entera.
export function AddShakeButton({ view, person, meal, confirmations, date, now, additions, mine }: ButtonProps) {
  if (!canAddShake(view, person, meal, confirmations, date) || !person.profile || person.status.status !== 'ready') return null
  const expected = expectedProtein(view, confirmations, date, person.member.userId)
  const targetG = person.status.target.proteinG
  if (expected === null || !belowProteinTarget(expected, targetG)) return null
  const { displayName, userId } = person.member
  // Con el aviso de proteína baja en esta misma tarjeta, el batido ya se ofrece arriba: no se pide dos veces.
  const low = date >= todayISO(now) ? proteinLow(view, confirmations, date, now, userId) : null
  if (low?.dose && low.meal === meal) return null
  const choices = shakeChoices(view, person, meal, confirmations, date)
  if (!choices) return null
  const pick = (dose: { foodId: string; grams: number }, replacesMeal: boolean) =>
    additions.add(
      { name: displayName, meal, self: mine },
      { date, meal, userId, foodId: dose.foodId, grams: dose.grams, kind: 'shake', proposed: true, replacesMeal },
      'Batido',
    )
  if (choices.swap) {
    return (
      <ShakeChoiceButtons
        choices={{ add: choices.add, swap: choices.swap }}
        meal={meal}
        prefersSwap={person.profile.shakeReplacesMeal}
        name={mine ? undefined : displayName}
        disabled={additions.busy}
        onPick={pick}
      />
    )
  }
  const dose = choices.add
  const amount = doseText(dose.grams)
  // Si ni la dosis máxima llega, se dice antes de pulsar (bug 77).
  const stillMissing = Math.round(targetG - expected - dose.protein)
  const button = (
    <Button
      type="button"
      variant="ghost"
      disabled={additions.busy}
      aria-label={`Añadir batido · ${amount}`}
      className="min-h-11 gap-1 self-start px-0 text-[13px] tabular-nums text-primary hover:text-primary"
      onClick={() => pick(dose, false)}
    >
      <Plus className="size-4" strokeWidth={2.2} aria-hidden />
      Batido · {amount}
    </Button>
  )
  if (!(stillMissing >= 1)) return button
  return (
    <div className="flex flex-col self-start">
      {button}
      <p className="-mt-2 pb-1 text-[13px] tabular-nums text-muted-foreground">Aun así faltarán {stillMissing} g de proteína</p>
    </div>
  )
}

// El vaso de la fila del batido: lleno; si la fila acaba de entrar, se llena desde abajo.
export function ShakeGlass() {
  return (
    <span className="relative flex shrink-0 self-center">
      <GlassWater className="size-4" strokeWidth={1.9} aria-hidden />
      <svg aria-hidden viewBox="0 0 24 24" className="absolute inset-0 size-4">
        <path
          className="origin-bottom fill-primary/45 transition-transform delay-140 duration-420 ease-enter [transform-box:fill-box] motion-reduce:transition-none in-data-enter:starting:scale-y-0"
          d="M6 11.5h12l-.9 8.7a1 1 0 0 1-1 .8H7.9a1 1 0 0 1-1-.8z"
        />
      </svg>
    </span>
  )
}

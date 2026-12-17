import { GlassWater, Plus } from 'lucide-react'
import { Fragment, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { RowMenu } from '@/components/RowMenu'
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
import { shakeDoseFor } from '@/lib/shakeDose'
import { belowProteinTarget } from '@/lib/targetTolerance'
import { Quantity } from './Quantity'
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
}

// Lo que se ha añadido a esta comida, fila a fila, con «⋯ › Quitar» (solo mientras la persona no la haya confirmado).
export function AddedRows({ person, meal, catalog, additions, shakeAction, missingWithout, recalculate }: RowsProps) {
  const { displayName } = person.member
  return additionsOf(person, meal).map((addition) => {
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
      <Fragment key={addition.id}>
        {/* En media pantalla («Casa») la cantidad baja de línea antes que partir el nombre. */}
        <div className="flex flex-wrap items-center justify-between gap-x-1">
          <span className="flex min-w-0 items-center gap-1 text-body">
            {isShake ? <GlassWater className="size-4 shrink-0 self-center" strokeWidth={1.9} aria-hidden /> : null}
            <span className={isShake ? 'whitespace-nowrap' : 'min-w-0 break-words'}>
              {isShake ? (alone ? 'Batido' : '+ Batido') : `+ ${name}`}
            </span>
          </span>
          <span className="ml-auto flex shrink-0 items-center">
            {/* El batido va siempre en gramos. */}
            <Quantity {...amountOf(isShake ? undefined : food, addition.grams)} />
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
                {
                  label: removeLabel,
                  onSelect: () => additions.remove({ name: displayName, meal }, addition, name),
                  destructive: !replaces,
                },
              ]}
            />
          </span>
        </div>
        {isShake && shakeAction}
      </Fragment>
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
      <div key={item.key} className="flex flex-wrap items-baseline justify-between gap-x-1">
        <span className="flex min-w-0 items-center gap-1 text-body">
          {isShake ? <GlassWater className="size-4 shrink-0 self-center" strokeWidth={1.9} aria-hidden /> : null}
          <span className={isShake ? 'whitespace-nowrap' : 'min-w-0 break-words'}>
            {isShake ? (alone ? 'Batido' : '+ Batido') : `+ ${food?.name ?? 'Alimento'}`}
          </span>
        </span>
        <span className="ml-auto">
          <Quantity {...amountOf(isShake ? undefined : food, item.grams)} />
        </span>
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
}

// ¿Se puede añadir un batido a esta comida? Solo a media mañana o a la merienda (fase 46), con el batido activado, sin
// otro ya hoy y con la comida aún por hacer en casa.
function shakeFood(view: DayView, person: DayPerson, meal: MealType, confirmations: MealConfirmation[], date: string): Food | null {
  const { profile } = person
  const entry = person.menu.find((item) => item.meal === meal)
  if (!isShakeMeal(meal) || !profile?.shakeEnabled || !profile.shakeFoodId || !entry || entry.isFree || entry.option === null) return null
  const pending = !person.awayMeals.includes(meal) && !confirmations.some((item) => item.date === date && item.meal === meal && item.logs.some((log) => log.userId === person.member.userId))
  const hasMeals = person.portions?.meals[meal] !== undefined
  if (!pending || !hasMeals || hasShakeOn(person, confirmations)) return null
  return view.catalog.foods.get(profile.shakeFoodId) ?? null
}

// «Añadir batido» (fase 36 C): solo si el día no llega al objetivo de proteína (ofrecido de más se lee como
// recomendación), con la dosis que cubre lo que falta. El texto visible es corto («Batido · 25 g») porque en «Casa» vive en media pantalla; el lector oye la acción entera.
export function AddShakeButton({ view, person, meal, confirmations, date, now, additions }: ButtonProps) {
  const food = shakeFood(view, person, meal, confirmations, date)
  if (!food || !person.profile || person.status.status !== 'ready') return null
  const expected = expectedProtein(view, confirmations, date, person.member.userId)
  const targetG = person.status.target.proteinG
  if (expected === null || !belowProteinTarget(expected, targetG)) return null
  const dose = shakeDoseFor(person.profile, food, targetG - expected)
  if (!dose) return null
  const { displayName, userId } = person.member
  // Con el aviso de proteína baja en esta misma tarjeta, el batido ya se ofrece arriba: no se pide dos veces.
  const low = date >= todayISO(now) ? proteinLow(view, confirmations, date, now, userId) : null
  if (low?.dose && low.meal === meal) return null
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
      onClick={() =>
        additions.add({ name: displayName, meal }, { date, meal, userId, foodId: dose.foodId, grams: dose.grams, kind: 'shake', proposed: true }, 'Batido')
      }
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

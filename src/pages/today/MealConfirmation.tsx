import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import type { MenuEntry } from '@/lib/dayMenu'
import type { Catalog } from '@/lib/dayPortions'
import { isNoPlanDay } from '@/lib/dayView'
import { formatDecimal } from '@/lib/decimal'
import type { MealConfirmation as Confirmation, MissingLine } from '@/lib/mealLogs'
import type { MealTimes } from '@/lib/mealSchedule'
import { isConfirmable, needsConfirmation } from '@/lib/pendingMeals'
import { pluralizeUnit } from '@/lib/text'
import { confirmMealPath } from '@/routes/paths'
import { ConfirmedLines, ConfirmedMenu, type ConfirmedActions } from './ConfirmedMeal'
import { QuickConfirm, type QuickConfirmContext } from './QuickConfirm'
import type { DayPerson } from './useDayPortions'
import type { SwitchVariant } from './useMealSwitch'

function missingText(line: MissingLine, catalog: Catalog): string {
  if (line.dishId !== null) return `${pluralizeUnit(line.quantity, 'ración')} de ${catalog.dishes.get(line.dishId)?.name ?? 'un plato'}`
  const name = (line.foodId ? catalog.foods.get(line.foodId)?.name : undefined) ?? 'un alimento'
  return `${formatDecimal(line.quantity, 0)} g de ${name.toLowerCase()}`
}

type Props = {
  entry: MenuEntry
  // Menú del día: de ahí sale quién tiene un día sin plan (mejora 104).
  menu: MenuEntry[]
  // Quienes se ven: en «Mi día», solo quien mira.
  people: DayPerson[]
  mine: boolean
  catalog: Catalog
  date: string
  now: Date
  // Horario de quien mira (pendingMeals.ts).
  times: MealTimes
  confirmation: Confirmation | undefined
  // Lo ya confirmado (líneas y «⋯»), si la tarjeta no lo enseña ya en su cabecera.
  actions: ConfirmedActions
  showSummary: boolean
  // La cabecera ya nombra a quiénes afecta (terminada sin comer): el resumen no los repite.
  namedAbove?: boolean
  quick: QuickConfirmContext
  // Tarjeta plegada (issue 124): solo lo pendiente, en compacto. `change` pinta «Cambiar» si hoy se ofrece.
  compact?: { change?: (variant: SwitchVariant) => ReactNode }
}

// Pie de la tarjeta de comida: enseñar cómo quedó cada persona (y permitir deshacerlo) y pedir lo que falte.
export function MealConfirmation(props: Props) {
  const { entry, menu, people, mine, catalog, date, now, times, confirmation, actions, showSummary, quick, compact } = props
  const confirmable = needsConfirmation(entry) && isConfirmable(date, entry.meal, now, times)
  const logs = confirmation?.logs.filter((log) => people.some((item) => item.member.userId === log.userId)) ?? []
  const pending = people.filter((item) => !logs.some((log) => log.userId === item.member.userId))
  const noPlanPending = pending.filter((item) => isNoPlanDay(item, menu))
  const normalPending = pending.filter((item) => !isNoPlanDay(item, menu))
  const mixed = noPlanPending.length > 0 && normalPending.length > 0

  // En «Casa» mixto cada persona tiene sus opciones: confirmar lo del plan de una no apunta nada de la que
  // tiene un día sin plan, y al revés.
  const pendingActions = () => {
    if (pending.length === 0 || !confirmable) return null
    if (mixed) {
      return (
        <>
          {normalPending.map((item) => (
            <QuickConfirm
              key={item.member.userId}
              {...quick}
              entry={entry}
              date={date}
              only={item.member.userId}
              forMe={false}
              personName={item.member.displayName}
            />
          ))}
          {noPlanPending.map((item) => (
            <div key={item.member.userId} className="flex flex-col gap-2">
              <p className="text-label text-muted-foreground">{item.member.displayName} · día sin plan</p>
              <QuickConfirm
                {...quick}
                entry={entry}
                date={date}
                only={item.member.userId}
                forMe={false}
                personName={item.member.displayName}
                noPlan
              />
            </div>
          ))}
        </>
      )
    }
    if (noPlanPending.length > 0) {
      const only = pending.length === 1 ? pending[0].member.userId : null
      return (
        <QuickConfirm
          {...quick}
          entry={entry}
          date={date}
          only={only}
          forMe={mine}
          personName={!mine && pending.length === 1 && people.length > 1 ? pending[0].member.displayName : undefined}
          noPlan
        />
      )
    }
    // En «Mi día», que otra persona haya confirmado no cambia lo que se me pide.
    if (!confirmation || (mine && logs.length === 0)) {
      return (
        <QuickConfirm
          {...quick}
          entry={entry}
          date={date}
          only={mine ? people[0].member.userId : null}
          forMe={mine}
          compact={compact !== undefined}
          change={compact?.change?.('tile')}
        />
      )
    }
    return (
      <>
        <Button asChild className="w-full">
          {/* Con una sola persona se pregunta solo por ella: quien se resolvió solo no se guarda de paso. */}
          <Link to={confirmMealPath(date, entry.meal, { person: pending.length === 1 ? pending[0].member.userId : undefined })}>
            Confirmar {pending.length === 1 ? `lo de ${pending[0].member.displayName}` : 'lo que falta'}
          </Link>
        </Button>
        {compact?.change?.('wide')}
      </>
    )
  }

  // Plegada, en un día sin plan no se ofrece nada: sus opciones van solo al desplegar.
  if (compact) return noPlanPending.length > 0 ? null : pendingActions()

  return (
    <>
      {showSummary && confirmation && logs.length > 0 && (
        <div className="flex flex-col gap-2 rounded-inner bg-secondary p-2.5">
          <div className="flex items-start justify-between gap-2">
            <ConfirmedLines people={people} logs={logs} named={!props.namedAbove} />
            <ConfirmedMenu actions={actions} />
          </div>
          {actions.undo}
        </div>
      )}
      {confirmation && confirmation.missing.length > 0 && (
        <p role="status" className="flex items-start gap-2 rounded-card bg-warning-soft p-3 text-body text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span>Faltaban {confirmation.missing.map((line) => missingText(line, catalog)).join(', ')} al confirmar.</span>
        </p>
      )}
      {pendingActions()}
    </>
  )
}

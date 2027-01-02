import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import type { MenuEntry } from '@/lib/dayMenu'
import { isNoPlanDay } from '@/lib/dayView'
import type { MealConfirmation as Confirmation } from '@/lib/mealLogs'
import type { MealTimes } from '@/lib/mealSchedule'
import { isConfirmable, needsConfirmation } from '@/lib/pendingMeals'
import { confirmMealPath } from '@/routes/paths'
import { eatsNothing } from './compensationView'
import { useCardActionVariant } from './cardActionContext'
import { QuickConfirm, type QuickConfirmContext } from './QuickConfirm'
import type { DayPerson } from './useDayPortions'
import type { SwitchVariant } from './useMealSwitch'

type Props = {
  entry: MenuEntry
  // Menú del día: de ahí sale quién tiene un día sin plan (mejora 104).
  menu: MenuEntry[]
  // Quienes se ven: en «Mi día», solo quien mira.
  people: DayPerson[]
  mine: boolean
  date: string
  now: Date
  // Horario de quien mira (pendingMeals.ts).
  times: MealTimes
  confirmation: Confirmation | undefined
  quick: QuickConfirmContext
  // Tarjeta plegada (issue 124): solo lo pendiente, en compacto. `change` pinta «Cambiar» si hoy se ofrece.
  compact?: { change?: (variant: SwitchVariant) => ReactNode }
}

// Pie de la tarjeta de comida: pedir lo que falte. Cómo quedó cada persona lo cuentan sus filas y sus paneles.
export function MealConfirmation(props: Props) {
  const { entry, menu, people, mine, date, now, times, confirmation, quick, compact } = props
  const confirmable = needsConfirmation(entry) && isConfirmable(date, entry.meal, now, times)
  const logs = confirmation?.logs.filter((log) => people.some((item) => item.member.userId === log.userId)) ?? []
  const pending = people.filter((item) => !logs.some((log) => log.userId === item.member.userId))
  // A quien tiene la comida quitada no se le confirma nada.
  const eaters = pending.filter((item) => !eatsNothing(item, entry.meal))
  const noPlanPending = eaters.filter((item) => isNoPlanDay(item, menu))
  const normalPending = eaters.filter((item) => !isNoPlanDay(item, menu))
  const mixed = noPlanPending.length > 0 && normalPending.length > 0
  const skipsSomeone = eaters.length < pending.length
  const mainVariant = useCardActionVariant()

  // En «Casa» mixto cada persona tiene sus opciones: confirmar lo del plan de una no apunta nada de la que
  // tiene un día sin plan, y al revés.
  const pendingActions = () => {
    if (eaters.length === 0 || !confirmable) return null
    if (mixed || skipsSomeone) {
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
      <Button asChild variant={mainVariant} className="w-full">
        {/* Con una sola persona se pregunta solo por ella: quien se resolvió solo no se guarda de paso. */}
        <Link to={confirmMealPath(date, entry.meal, { person: pending.length === 1 ? pending[0].member.userId : undefined })}>
          Confirmar {pending.length === 1 ? `lo de ${pending[0].member.displayName}` : 'lo que falta'}
        </Link>
      </Button>
    )
  }

  // Plegada, en un día sin plan no se ofrece nada: sus opciones van solo al desplegar.
  if (compact && noPlanPending.length > 0) return null
  return pendingActions()
}

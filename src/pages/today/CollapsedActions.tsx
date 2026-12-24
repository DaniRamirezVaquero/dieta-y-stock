import type { MenuEntry } from '@/lib/dayMenu'
import type { Catalog } from '@/lib/dayPortions'
import { todayISO } from '@/lib/dates'
import type { MealConfirmation as Confirmation } from '@/lib/mealLogs'
import type { MealTimes } from '@/lib/mealSchedule'
import { isConfirmable, needsConfirmation } from '@/lib/pendingMeals'
import type { ConfirmedActions } from './ConfirmedMeal'
import { MealConfirmation } from './MealConfirmation'
import type { QuickConfirmContext } from './QuickConfirm'
import type { DayPerson } from './useDayPortions'
import { useMealSwitch, type MealSwitchProps } from './useMealSwitch'

type Props = {
  entry: MenuEntry
  menu: MenuEntry[]
  people: DayPerson[]
  mine: boolean
  catalog: Catalog
  date: string
  now: Date
  times: MealTimes
  confirmation: Confirmation | undefined
  quick: QuickConfirmContext
  // null si hoy no se ofrece cambiar esta comida.
  switching: MealSwitchProps | null
}

const NO_ACTIONS: ConfirmedActions = { items: [], undo: null, name: '' }

// Lo que se puede hacer con una comida sin desplegarla (issue 124): confirmar, cambiar, fuera y saltada. Qué comidas
// lo ofrecen lo decide la tarjeta; a quién se confirma, el mismo pie que al desplegarla.
export function CollapsedActions({ switching, ...props }: Props) {
  const change = useMealSwitch(switching)
  const { entry, date, now, times } = props
  const confirmable = needsConfirmation(entry) && isConfirmable(date, entry.meal, now, times)
  return (
    <>
      {confirmable ? (
        <MealConfirmation {...props} actions={NO_ACTIONS} showSummary={false} compact={{ change: change?.trigger }} />
      ) : (
        // Aún sin hora de confirmar solo cabe cambiarla; lo ya pasado de plazo no gana nada.
        date >= todayISO(now) && change?.trigger('wide')
      )}
      {change?.panel}
    </>
  )
}

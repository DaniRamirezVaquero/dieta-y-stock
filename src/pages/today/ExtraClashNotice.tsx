import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { isValidISODate } from '@/lib/dates'
import { mealWithArticle, mealWithDe } from '@/lib/dietLabels'
import { clashingMeal } from '@/lib/extraClash'
import { withAutoAway } from '@/lib/mealAutoAway'
import type { MealTimes } from '@/lib/mealSchedule'
import { isConfirmable } from '@/lib/pendingMeals'
import { confirmMealPath } from '@/routes/paths'
import { timeText } from './extraMealView'
import { useAppNow } from './useAppNow'
import { useDayPortions } from './useDayPortions'
import type { ReadyDay } from './useExtraMealForm'

type Props = {
  householdId: string
  // El día ya cargado y su fecha; con otra fecha escrita se carga la suya.
  day: ReadyDay
  loadedDate: string
  date: string
  time: string
  userIds: string[]
  times: MealTimes
  editing: boolean
}

// La puntual a la hora de una comida del plan se suma a ella (#324): se avisa y, al crear, se deja sustituirla.
export function ExtraClashNotice({ householdId, day, loadedDate, date, time, userIds, times, editing }: Props) {
  const now = useAppNow()
  const other = date !== loadedDate && isValidISODate(date)
  const loaded = useDayPortions(other ? householdId : null, other ? date : loadedDate)
  const source = other ? (loaded.status === 'ready' ? loaded : null) : date === loadedDate ? day : null
  if (!source) return null
  const clash = clashingMeal(
    { ...source, confirmations: withAutoAway(source, date, now) },
    { date, time, userIds, times },
  )
  if (!clash) return null
  const canReplace = !editing && isConfirmable(date, clash.meal, now, times)
  return (
    <div role="status" className="flex flex-col gap-1.5 rounded-inner bg-secondary p-2.5 text-body">
      <p className="tabular-nums">
        A esa hora tienes {mealWithArticle(clash.meal)} ({timeText(clash.time)}). Esto se suma.
      </p>
      {canReplace && (
        <Button asChild variant="outline" className="min-h-11 self-start whitespace-normal">
          <Link to={confirmMealPath(date, clash.meal, { mode: 'otra', person: userIds.length === 1 ? userIds[0] : undefined })}>
            Es en lugar {mealWithDe(clash.meal)}
          </Link>
        </Button>
      )}
    </div>
  )
}

import { useImperativeHandle, useRef, type Ref } from 'react'
import { MEAL_LABEL, type MealType } from '@/lib/dietLabels'
import type { MealConfirmation } from '@/lib/mealLogs'
import { mealTimeOf, type MealTimes } from '@/lib/mealSchedule'
import { isConfirmable } from '@/lib/pendingMeals'
import { ConfirmedMenu, useConfirmedActions } from './ConfirmedMeal'
import { PersonRows } from './PersonRows'
import { loggedState } from './personState'
import type { AdditionNotice } from './useAdditions'
import type { DayPerson } from './useDayPortions'

type Props = {
  meal: MealType
  date: string
  // Quienes se ven: en «Mi día», solo quien mira.
  people: DayPerson[]
  mine: boolean
  confirmation: MealConfirmation | undefined
  householdId: string
  now: Date
  times: MealTimes
  ref?: Ref<HTMLElement>
  onNotice: (notice: AdditionNotice) => void
  onChanged: () => void
}

// Issue 302: una comida apuntada de un día que ya no cubre ninguna dieta. No hay plato del plan que enseñar: cómo fue
// para cada persona y el «⋯» para cambiarlo o deshacerlo.
export function RecordedMealCard({ meal, date, people, mine, confirmation, householdId, now, times, ref, onNotice, onChanged }: Props) {
  const card = useRef<HTMLElement>(null)
  useImperativeHandle(ref, () => card.current as HTMLElement, [])
  const logs = confirmation?.logs.filter((log) => people.some((item) => item.member.userId === log.userId)) ?? []
  const free = logs.some((log) => log.status === 'free')
  const actions = useConfirmedActions({
    householdId,
    date,
    meal,
    people,
    logs,
    allLogs: confirmation?.logs ?? [],
    mine,
    // Una libre no pasa por el formulario de confirmar: sin dieta solo se puede deshacer.
    confirmable: !free && isConfirmable(date, meal, now, times),
    free,
    onUndone: (message) => {
      onNotice({ message })
      onChanged()
    },
  })
  const rows = people.flatMap((item) => {
    const log = logs.find((candidate) => candidate.userId === item.member.userId)
    if (!log) return []
    const { userId, displayName } = item.member
    return [{ userId, name: displayName, person: item.person, state: loggedState(log, mine) }]
  })
  const titleId = `meal-${date}-${meal}-title`

  return (
    <article
      ref={card}
      id={`meal-${date}-${meal}`}
      aria-labelledby={titleId}
      className="flex scroll-mb-24 scroll-mt-[calc(var(--notice-top)+68px)] flex-col gap-2.5 rounded-card bg-secondary p-3.5 dark:ring-1 dark:ring-border"
    >
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 id={titleId} className="min-w-0 text-body font-[650] tabular-nums">
          {`${MEAL_LABEL[meal]} · ${mealTimeOf(times, meal, date).replace(/^0/, '')}`}
        </h2>
        <ConfirmedMenu actions={actions} />
      </div>
      {actions.undo}
      <PersonRows rows={rows} mine={mine} />
    </article>
  )
}

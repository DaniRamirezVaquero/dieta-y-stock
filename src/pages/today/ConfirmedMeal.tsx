import { useState, type ReactNode } from 'react'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import type { MealType } from '@/lib/dietLabels'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { undoneText } from '@/lib/mealConfirmationText'
import { undoMealConfirmation, type MealLog } from '@/lib/mealLogs'
import { confirmMealPath, FOR_ME } from '@/routes/paths'
import { PersonCircle } from './PersonCircle'
import type { DayPerson } from './useDayPortions'

type Props = {
  householdId: string
  date: string
  meal: MealType
  // Quienes se ven, y los registros de toda la comida (para la pregunta de deshacer).
  people: DayPerson[]
  logs: MealLog[]
  allLogs: MealLog[]
  mine: boolean
  confirmable: boolean
  // Comida libre: lo resuelto solo se corrige en el panel de cada persona, sin «Cambiar».
  free: boolean
  // Con lo que se avisa tras deshacer.
  onUndone: (message: string) => void
}

// Lo que se puede hacer con lo ya confirmado: una sola puerta («⋯») para Cambiar y Deshacer. Deshacer es reversible (se
// vuelve a confirmar), así que no pregunta; `undo` es su fallo, si lo hay.
export function useConfirmedActions({ householdId, date, meal, people, logs, allLogs, mine, confirmable, free, onUndone }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const allAuto = logs.length === people.length && logs.every((log) => log.auto)
  // Con todo resuelto solo hay un único «Cambiar»: no hace falta nombrar a nadie.
  const several = people.length > 1 && !allAuto
  const items: RowMenuItem[] = []
  // Con varias personas, cada una en su línea del menú, con su círculo.
  const lineOf = (item: DayPerson, log: MealLog) =>
    several
      ? { group: { id: item.member.userId, label: item.member.displayName, icon: <PersonCircle person={item.person} kind={log.status} /> } }
      : {}
  const change = (item: DayPerson, log: MealLog, name: string) => {
    const person = mine && !several ? FOR_ME : log.userId
    const path = log.auto
      ? allAuto
        ? confirmMealPath(date, meal, { mode: 'fuera', person: mine ? FOR_ME : undefined })
        : confirmMealPath(date, meal, { person, edit: false })
      : confirmMealPath(date, meal, { person, edit: true })
    items.push({ label: 'Cambiar', srName: several ? `lo de ${name}` : undefined, to: path, ...lineOf(item, log) })
  }
  const undoFor = async (log: MealLog, name: string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    const result = await undoMealConfirmation(householdId, date, meal, log.userId)
    setBusy(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    onUndone(undoneText(mine && !several ? null : name, log, allLogs.filter((other) => other !== log)))
  }
  for (const item of people) {
    const log = logs.find((candidate) => candidate.userId === item.member.userId)
    if (!log) continue
    const name = item.member.displayName
    if (confirmable && !(free && log.auto)) change(item, log, name)
    if (!log.auto && !log.autoConfirmed) {
      items.push({
        label: 'Deshacer',
        srName: several ? `lo de ${name}` : undefined,
        ...lineOf(item, log),
        destructive: true,
        onSelect: () => void undoFor(log, name),
      })
    }
    // Todo lo que se ve se resolvió solo: un único «Cambiar» basta.
    if (allAuto) break
  }
  const undo: ReactNode = error ? (
    <p role="alert" className="w-full text-body text-destructive">
      {error}
    </p>
  ) : null
  return { items, undo, name: `cómo fue: ${MEAL_LABEL[meal].toLowerCase()}` }
}

export type ConfirmedActions = ReturnType<typeof useConfirmedActions>

export function ConfirmedMenu({ actions }: { actions: ConfirmedActions }) {
  if (actions.items.length === 0) return null
  return <RowMenu name={actions.name} label="Más acciones de esta comida" items={actions.items} />
}

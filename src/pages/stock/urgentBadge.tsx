import { spoilState, type FoodStockGroup } from '@/lib/stockView'
import { foodAmountText, isUrgent, sumOf } from './foodAmount'
import { OpenedBadge } from './OpenedBadge'

// El abierto de una fila que hay que gastar ya (el de fecha límite más próxima); sin urgencia, nada. La fila suma
// todos los envases: si además hay otros, el aviso dice cuánto es lo abierto para que lo recién comprado no parezca
// heredarlo (#306).
export function urgentBadge(group: FoodStockGroup, today: string) {
  const { food } = group
  if (!food) return null
  const urgent = group.items.filter((item) => isUrgent(item, food, today))
  const deadlineOf = (item: (typeof urgent)[number]) => spoilState(item, food.openDays, today).deadline ?? ''
  const [first] = [...urgent].sort((a, b) => deadlineOf(a).localeCompare(deadlineOf(b)))
  if (!first) return null
  const items = urgent.filter((item) => item.openedOn === first.openedOn && item.thawedOn === first.thawedOn)
  const amount = sumOf(items) < group.total ? foodAmountText(group, food, items) : undefined
  return <OpenedBadge openedOn={first.openedOn} thawedOn={first.thawedOn} openDays={food.openDays} today={today} amount={amount} />
}

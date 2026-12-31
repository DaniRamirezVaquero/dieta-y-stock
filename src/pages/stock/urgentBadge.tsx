import type { FoodStockGroup } from '@/lib/stockView'
import { foodAmountText, isUrgent, sumOf } from './foodAmount'
import { OpenedBadge } from './OpenedBadge'

// El abierto de una fila que hay que gastar ya (el de fecha límite más próxima); sin urgencia, nada. La fila suma
// todos los envases: si además hay otros, el aviso dice cuánto es lo abierto para que lo recién comprado no parezca
// heredarlo (#306).
export function urgentBadge(group: FoodStockGroup, today: string) {
  const { food } = group
  if (!food) return null
  const urgent = group.items.filter((item) => isUrgent(item, food, today))
  const first = urgent.flatMap((item) => item.openedOn ?? []).sort()[0]
  if (first === undefined) return null
  const items = urgent.filter((item) => item.openedOn === first)
  const amount = sumOf(items) < group.total ? foodAmountText(group, food, items) : undefined
  return <OpenedBadge openedOn={first} openDays={food.openDays} today={today} amount={amount} />
}

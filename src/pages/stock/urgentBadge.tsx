import { openState, type FoodStockGroup } from '@/lib/stockView'
import { OpenedBadge } from './OpenedBadge'

// El abierto de una fila que hay que gastar ya (el de fecha límite más próxima); sin urgencia, nada.
export function urgentBadge(group: FoodStockGroup, today: string) {
  const openDays = group.food?.openDays ?? null
  const first = group.items
    .flatMap((item) => (item.openedOn !== null && openState(item.openedOn, openDays, today).urgent ? [item.openedOn] : []))
    .sort()[0]
  return first === undefined ? null : <OpenedBadge openedOn={first} openDays={openDays} today={today} />
}

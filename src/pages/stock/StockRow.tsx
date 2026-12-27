import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { formatDayRecent } from '@/lib/dates'
import type { StockItem } from '@/lib/stock'
import { stockItemPath } from '@/routes/paths'
import { OpenedBadge } from './OpenedBadge'

type StockRowProps = {
  item: StockItem
  name: string
  quantity: string
  today: string
}

// Recipiente de un envase en la lista del stock: nombre y estado a la izquierda, cantidad a la derecha.
export function StockRow({ item, name, quantity, today }: StockRowProps) {
  return (
    <li className="flex flex-col rounded-card bg-card shadow-recipiente dark:ring-1 dark:ring-border">
      <Link
        to={stockItemPath(item.id)}
        className="flex min-h-12 items-center justify-between gap-3 rounded-card px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <span className="flex min-w-0 flex-col items-start gap-1">
          <span className="text-body font-[650]">{name}</span>
          <span className="flex flex-wrap gap-1 empty:hidden">
            {item.openedOn !== null && <OpenedBadge openedOn={item.openedOn} openDays={null} today={today} />}
            {item.dishId !== null && <Badge>Hecho el {formatDayRecent(item.createdAt.slice(0, 10), today)}</Badge>}
          </span>
        </span>
        <span className="text-quantity shrink-0 tabular-nums">{quantity}</span>
      </Link>
    </li>
  )
}

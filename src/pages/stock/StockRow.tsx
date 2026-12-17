import { Eye } from 'lucide-react'
import { useId } from 'react'
import { Link } from 'react-router'
import { ConfirmFinish } from '@/components/ConfirmFinish'
import { Badge } from '@/components/ui/badge'
import { formatDayRecent } from '@/lib/dates'
import type { StockItem } from '@/lib/stock'
import { stockItemPath } from '@/routes/paths'
import { OpenedBadge } from './OpenedBadge'

type StockRowProps = {
  item: StockItem
  // `null`: la etiqueta de abierto ya dice qué envase es.
  name: string | null
  quantity: string
  today: string
  // `foods.open_days` del alimento: decide si el abierto avisa.
  openDays?: number | null
  // El alimento se usa a ojo por envase: la fila lo dice.
  byEye?: boolean
  // Con esto, la fila lleva «Se acabó».
  onFinish?: () => void
  // La fila es un lote y el botón solo acaba uno de sus envases: lo que quedaría. Se dice antes de tocarlo.
  lotLeft?: string | null
  finishing?: boolean
  // Cómo nombra «Se acabó» a la fila si `name` solo no basta (en la ficha del alimento, es el sitio o el estado).
  finishName?: string
}

// Recipiente de un envase: nombre y estado a la izquierda, cantidad a la derecha; el enlace ocupa la fila y, debajo,
// lo que se usa a ojo lleva «Se acabó» (al lado, el nombre se partiría en una pantalla estrecha).
export function StockRow({ item, name, quantity, today, openDays = null, byEye = false, onFinish, lotLeft = null, finishing = false, finishName = name ?? '' }: StockRowProps) {
  // El mismo alimento puede tener varias filas: el botón se describe con lo que dice la suya.
  const detailsId = useId()
  const finishText = lotLeft === null ? 'Se acabó' : 'Se acabó uno'
  return (
    <li className="flex flex-col rounded-card bg-card shadow-recipiente dark:ring-1 dark:ring-border">
      <Link
        id={detailsId}
        to={stockItemPath(item.id)}
        className="flex min-h-12 items-center justify-between gap-3 rounded-card px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <span className="flex min-w-0 flex-col items-start gap-1">
          {name !== null && <span className="text-body font-[650]">{name}</span>}
          <span className="flex flex-wrap gap-1 empty:hidden">
            {byEye && (
              <Badge>
                <Eye aria-hidden />A ojo
              </Badge>
            )}
            {item.openedOn !== null && (
              <OpenedBadge openedOn={item.openedOn} openDays={openDays} today={today} />
            )}
            {item.dishId !== null && <Badge>Hecho el {formatDayRecent(item.createdAt.slice(0, 10), today)}</Badge>}
          </span>
        </span>
        <span className="text-quantity shrink-0 tabular-nums">{quantity}</span>
      </Link>
      {onFinish && (
        <ConfirmFinish
          label={finishText}
          ariaLabel={`${finishText}: ${finishName}`}
          ariaDescribedBy={detailsId}
          variant="ghost"
          question={lotLeft === null ? '¿Seguro que se acabó?' : `¿Se acabó uno? Quedarán ${lotLeft}.`}
          detail="No se puede deshacer."
          busy={finishing}
          onConfirm={onFinish}
          className="mr-1 mb-1 -mt-1 min-h-11 self-end"
          panelClassName="mx-2 mb-2 w-auto bg-secondary"
        />
      )}
    </li>
  )
}

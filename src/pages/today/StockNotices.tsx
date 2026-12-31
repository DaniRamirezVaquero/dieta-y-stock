import { CookingPot, PackageOpen } from 'lucide-react'
import { useLocation } from 'react-router'
import { Notice } from '@/components/Notice'
import { formatDecimal } from '@/lib/decimal'
import { LOCATION_IN, type StockNotice } from '@/lib/stockView'
import { cn } from '@/lib/utils'
import { stockItemPath, stockLocationPath } from '@/routes/paths'

type Prepared = Extract<StockNotice, { kind: 'prepared' }>

// Con un solo envase el aviso lleva a él; con varios, a la lista de ese sitio.
const preparedPath = (notice: Prepared) =>
  notice.itemIds.length === 1 ? stockItemPath(notice.itemIds[0]) : stockLocationPath(notice.location)

type Opened = Extract<StockNotice, { kind: 'opened' }>

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// Dónde está, desde cuándo, hasta cuándo y cuánto falta. El que no se estropea no corre prisa.
function openedDetail(notice: Opened): string {
  const where = capitalize(LOCATION_IN[notice.location])
  const missing = notice.missing === null ? null : `faltan ${formatDecimal(notice.missing, 0)}\u00a0g`
  if (notice.perishable) return [where, notice.text, notice.deadlineText, missing].filter(Boolean).join(' · ')
  return `${where}. Usa ese antes de abrir otro.${missing ? ` ${capitalize(missing)}.` : ''}`
}

// Lleva a la ficha del envase, para corregir lo que esté mal, y de ahí se vuelve aquí.
function OpenedNotice({ notice }: { notice: Opened }) {
  const { pathname, search } = useLocation()
  const back = { to: `${pathname}${search}`, label: 'Comida' }
  return (
    <Notice
      icon={PackageOpen}
      level={notice.perishable ? 'attention' : 'note'}
      to={stockItemPath(notice.itemId)}
      state={{ back }}
      title={`${notice.thawed ? 'Descongelado:' : 'Envase abierto de'} ${lowerFirst(notice.foodName)}`}
      detail={openedDetail(notice)}
      className="py-3"
    />
  )
}

// Avisos derivados del stock en la ficha de cocina: envases abiertos y platos ya preparados. La tarjeta de comida de
// «Hoy» tiene sus propias filas (`MealStockRows`).
export function StockNotices({ notices, className }: { notices: StockNotice[]; className?: string }) {
  if (notices.length === 0) return null
  return (
    <div className={cn('flex flex-col divide-y divide-border', className)}>
      {notices.map((notice) =>
        notice.kind === 'opened' ? (
          <OpenedNotice key={notice.itemId} notice={notice} />
        ) : (
          <Notice
            key={`${notice.dishId}-${notice.location}`}
            icon={CookingPot}
            level="note"
            to={preparedPath(notice)}
            title={`Tienes ${notice.servings} ${notice.servings === 1 ? 'ración preparada' : 'raciones preparadas'}`}
            detail={capitalize(LOCATION_IN[notice.location])}
            className="py-3"
          />
        ),
      )}
    </div>
  )
}

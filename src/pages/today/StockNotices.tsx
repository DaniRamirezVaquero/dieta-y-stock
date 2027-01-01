import { PackageOpen } from 'lucide-react'
import { useLocation } from 'react-router'
import { Notice } from '@/components/Notice'
import { formatDecimal } from '@/lib/decimal'
import { LOCATION_IN, type StockNotice } from '@/lib/stockView'
import { cn } from '@/lib/utils'
import { stockItemPath } from '@/routes/paths'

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

// Envases abiertos en la ficha de cocina; las raciones preparadas van por opción (`ReadyNotices`). La tarjeta de comida
// de «Hoy» tiene sus propias filas (`MealStockRows`).
export function StockNotices({ notices, className }: { notices: StockNotice[]; className?: string }) {
  const opened = notices.filter((notice): notice is Opened => notice.kind === 'opened')
  if (opened.length === 0) return null
  return (
    <div className={cn('flex flex-col divide-y divide-border', className)}>
      {opened.map((notice) => (
        <OpenedNotice key={notice.itemId} notice={notice} />
      ))}
    </div>
  )
}

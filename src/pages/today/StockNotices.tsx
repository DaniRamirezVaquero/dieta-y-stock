import { CookingPot, PackageOpen } from 'lucide-react'
import { useLocation } from 'react-router'
import { ConfirmFinish } from '@/components/ConfirmFinish'
import { Notice } from '@/components/Notice'
import { formatDecimal } from '@/lib/decimal'
import { LOCATION_IN, type StockNotice } from '@/lib/stockView'
import { cn } from '@/lib/utils'
import { ROUTES, stockItemPath, stockLocationPath } from '@/routes/paths'
import type { FinishPack } from './useFinishPack'

type Prepared = Extract<StockNotice, { kind: 'prepared' }>

// Con un solo envase el aviso lleva a él; con varios, a la lista de ese sitio.
const preparedPath = (notice: Prepared) =>
  notice.itemIds.length === 1 ? stockItemPath(notice.itemIds[0]) : stockLocationPath(notice.location)

type Opened = Extract<StockNotice, { kind: 'opened' }>

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// Dónde está, desde cuándo, hasta cuándo y cuánto. El que no se estropea no corre prisa.
function openedDetail(notice: Opened, ask: boolean, eaten: boolean): string {
  const where = capitalize(LOCATION_IN[notice.location])
  // Ya comida, las fechas y el «usa ese» no sirven: solo queda saber si se acabó.
  if (eaten) return `${where} · quedan ${formatDecimal(notice.quantity)}\u00a0g`
  const missing = notice.missing === null ? null : `faltan ${formatDecimal(notice.missing, 0)}\u00a0g`
  const left = ask ? `quedan ${formatDecimal(notice.quantity)}\u00a0g` : null
  if (notice.perishable) return [where, notice.text, notice.deadlineText, missing, left].filter(Boolean).join(' · ')
  const extra = [missing, left].flatMap((part) => (part ? [` ${capitalize(part)}.`] : []))
  return `${where}. Usa ese antes de abrir otro.${extra.join('')}`
}

// Lleva a la ficha del envase, para corregir lo que esté mal, y de ahí se vuelve aquí. Si queda poco y la pantalla lo permite, se puede dar por acabado de un toque.
function OpenedNotice({ notice, finish, onCard, eaten = false }: { notice: Opened; finish?: FinishPack; onCard?: boolean; eaten?: boolean }) {
  const { pathname, search } = useLocation()
  const back = { to: `${pathname}${search}`, label: pathname === ROUTES.today ? 'Hoy' : 'Comida' }
  const ask = notice.low && finish !== undefined
  const error = finish?.error?.itemId === notice.itemId ? finish.error.message : null
  return (
    <Notice
      icon={PackageOpen}
      level={notice.perishable && !eaten ? 'attention' : 'note'}
      onCard={onCard}
      to={stockItemPath(notice.itemId)}
      state={{ back }}
      title={`Envase abierto de ${lowerFirst(notice.foodName)}`}
      detail={openedDetail(notice, ask, eaten)}
      className="py-3"
    >
      {ask && (
        <ConfirmFinish
          label="¿Se acabó?"
          variant="outline"
          question="¿Dar el envase por acabado?"
          detail={`Lo que queda (${formatDecimal(notice.quantity)}\u00a0g) se apunta como gastado. No se puede deshacer.`}
          busy={finish.busy.has(notice.itemId)}
          onConfirm={() => finish.onFinish(notice)}
          className="min-h-11 text-foreground"
          panelClassName={onCard ? 'bg-card' : 'bg-secondary'}
        />
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </Notice>
  )
}

type Props = {
  notices: StockNotice[]
  finish?: FinishPack
  onCard?: boolean
  // Dentro de una tarjeta de comida: comparte líneas con los demás avisos de la tarjeta.
  inMeal?: boolean
  // La comida ya está confirmada.
  eaten?: boolean
  className?: string
}

// Avisos derivados del stock para una comida: envases abiertos y platos ya preparados.
export function StockNotices({ notices, finish, onCard, inMeal, eaten, className }: Props) {
  if (notices.length === 0) return null
  return (
    <div data-meal-notice={inMeal || undefined} className={cn('flex flex-col divide-y divide-border', className)}>
      {notices.map((notice) =>
        notice.kind === 'opened' ? (
          <OpenedNotice key={notice.itemId} notice={notice} finish={finish} onCard={onCard} eaten={eaten} />
        ) : (
          <Notice
            key={`${notice.dishId}-${notice.location}`}
            icon={CookingPot}
            level="note"
            onCard={onCard}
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

import { CookingPot, PackageOpen } from 'lucide-react'
import { Link } from 'react-router'
import { ConfirmFinish } from '@/components/ConfirmFinish'
import { formatDecimal } from '@/lib/decimal'
import { LOCATION_IN, type StockNotice } from '@/lib/stockView'
import { stockItemPath, stockLocationPath } from '@/routes/paths'
import type { FinishPack } from './useFinishPack'

type Prepared = Extract<StockNotice, { kind: 'prepared' }>

// Con un solo envase el aviso lleva a él; con varios, a la lista de ese sitio.
const preparedPath = (notice: Prepared) =>
  notice.itemIds.length === 1 ? stockItemPath(notice.itemIds[0]) : stockLocationPath(notice.location)

type Opened = Extract<StockNotice, { kind: 'opened' }>

// El envase abierto. Si el alimento se estropea abierto (calabaza) dice su fecha límite; si no, es una nota
// discreta: «usa el abierto». Si queda poco y la pantalla lo permite, se puede dar por acabado de un toque.
function OpenedNotice({ notice, finish }: { notice: Opened; finish?: FinishPack }) {
  const ask = notice.low && finish !== undefined
  const error = finish?.error?.itemId === notice.itemId ? finish.error.message : null
  const deadline = notice.perishable && notice.deadlineText !== null ? ` · ${notice.deadlineText}` : ''
  return (
    <div
      className={
        notice.perishable
          ? 'flex flex-col gap-1.5 rounded-card bg-warning-soft px-3 py-2.5 text-[13.5px] text-warning-foreground'
          : 'flex flex-col gap-1.5 px-1 text-label font-normal text-muted-foreground'
      }
    >
      <div className="flex flex-wrap items-center justify-end gap-2">
        <p role="status" className="flex min-w-0 flex-[1_1_12rem] items-start gap-2">
          <PackageOpen className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span>
            <strong>{notice.foodName}</strong>:{' '}
            {notice.perishable
              ? `tienes un envase abierto ${LOCATION_IN[notice.location]} · ${notice.text}${deadline}`
              : `usa el abierto ${LOCATION_IN[notice.location]}`}
            {notice.missing !== null && <span className="tabular-nums"> · faltan {formatDecimal(notice.missing, 0)}&nbsp;g</span>}
            {ask && <span className="tabular-nums"> · quedan {formatDecimal(notice.quantity)}&nbsp;g</span>}
          </span>
        </p>
        {ask && (
          <ConfirmFinish
            label="¿Se acabó?"
            variant="outline"
            question="¿Dar el envase por acabado?"
            detail={`Lo que queda (${formatDecimal(notice.quantity)}\u00a0g) se apunta como gastado. No se puede deshacer.`}
            busy={finish.busy.has(notice.itemId)}
            onConfirm={() => finish.onFinish(notice)}
            className="text-foreground"
            panelClassName="bg-card"
          />
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-inner bg-card p-2 text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

// Avisos derivados del stock para una comida: envases abiertos (calabaza) y platos ya preparados (neutro).
export function StockNotices({ notices, finish }: { notices: StockNotice[]; finish?: FinishPack }) {
  if (notices.length === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      {notices.map((notice) =>
        notice.kind === 'opened' ? (
          <OpenedNotice key={notice.itemId} notice={notice} finish={finish} />
        ) : (
          <Link
            key={`${notice.dishId}-${notice.location}`}
            to={preparedPath(notice)}
            className="flex items-start gap-2 rounded-card bg-secondary px-3 py-2.5 text-[13.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          >
            <CookingPot className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
            <span>
              Tienes {notice.servings} {notice.servings === 1 ? 'ración preparada' : 'raciones preparadas'}{' '}
              {LOCATION_IN[notice.location]}
            </span>
          </Link>
        ),
      )}
    </div>
  )
}

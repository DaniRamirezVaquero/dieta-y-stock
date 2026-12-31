import { CookingPot, PackageOpen } from 'lucide-react'
import { useId } from 'react'
import { useLocation } from 'react-router'
import { ConfirmFinish } from '@/components/ConfirmFinish'
import { formatDecimal } from '@/lib/decimal'
import { LOCATION_IN } from '@/lib/stockView'
import { ROUTES, stockFoodPath, stockItemPath, stockLocationPath } from '@/routes/paths'
import { MealNoticeRow, ROW_ACTION_CLASS } from './MealNoticeRow'
import { openedRowText, type OpenedGroup, type PreparedStock } from './mealStockGroups'
import type { FinishPack } from './useFinishPack'

type OpenedProps = {
  group: OpenedGroup
  finish: FinishPack
  // La comida ya está confirmada: la tarjeta está teñida y las fechas sobran.
  eaten: boolean
  placed: boolean
}

// Los envases abiertos de un alimento. Con uno lleva a su ficha y con varios a la del alimento; de ahí se vuelve aquí.
// Si queda poco se pueden dar por acabados de un toque.
export function OpenedRow({ group, finish, eaten, placed }: OpenedProps) {
  const { pathname, search } = useLocation()
  const back = { to: `${pathname}${search}`, label: pathname === ROUTES.today ? 'Hoy' : 'Comida' }
  const nameId = useId()
  const { items } = group
  const count = items.length
  const ask = group.low
  const { due, detail } = openedRowText(group, { ask, eaten, placed })
  const error = items.some((item) => item.itemId === finish.error?.itemId) ? finish.error?.message : null
  const all = count === 2 ? 'los dos' : `los ${count}`
  return (
    <MealNoticeRow
      icon={PackageOpen}
      urgent={group.urgent && !eaten}
      nameId={nameId}
      name={
        <>
          <span className="sr-only">Abierto: </span>
          {group.foodName}
        </>
      }
      detail={
        <>
          {due && <span className="text-warning-foreground">{due}</span>}
          {due && detail && ' · '}
          {detail}
        </>
      }
      to={count === 1 ? stockItemPath(items[0].itemId) : stockFoodPath(group.foodId, group.location)}
      state={{ back }}
      action={
        ask && (
          <ConfirmFinish
            label="¿Se acabó?"
            ariaDescribedBy={nameId}
            variant="ghost"
            hideIcon
            question={count === 1 ? '¿Dar el envase por acabado?' : `¿Se acabaron ${all} envases?`}
            detail={`Lo que queda (${formatDecimal(group.quantity)}\u00a0g) se apunta como gastado. No se puede deshacer.`}
            confirmLabel={count === 1 ? undefined : `Sí, ${all}`}
            alternative={count === 1 ? undefined : { label: 'Solo uno', onConfirm: () => finish.onFinish([items[0]]) }}
            busy={items.some((item) => finish.busy.has(item.itemId))}
            onConfirm={() => finish.onFinish(items)}
            className={ROW_ACTION_CLASS}
            panelClassName={eaten ? 'mb-2 bg-card' : 'mb-2 bg-secondary'}
          />
        )
      }
    >
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </MealNoticeRow>
  )
}

export function PreparedRow({ notice }: { notice: PreparedStock }) {
  const where = LOCATION_IN[notice.location]
  return (
    <MealNoticeRow
      icon={CookingPot}
      // Con un solo envase lleva a él; con varios, a la lista de ese sitio.
      to={notice.itemIds.length === 1 ? stockItemPath(notice.itemIds[0]) : stockLocationPath(notice.location)}
      name={`Tienes ${notice.servings} ${notice.servings === 1 ? 'ración preparada' : 'raciones preparadas'}`}
      detail={where.charAt(0).toUpperCase() + where.slice(1)}
    />
  )
}

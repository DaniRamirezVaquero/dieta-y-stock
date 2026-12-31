import { useEffect, useRef } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { StockItemSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { LOCATION_LABEL } from '@/lib/catalogLabels'
import { todayISO } from '@/lib/dates'
import { stockRowGroups } from '@/lib/stockRows'
import { stockQuantity, stockQuantityText } from '@/lib/stockView'
import { stockItemPath, stockLocationPath, ROUTES } from '@/routes/paths'
import { PlanLoadError } from '../plan/PlanLoadError'
import { FinishNoticeBar } from './FinishNoticeBar'
import { PackCard } from './PackCard'
import { useFinish } from './useFinish'
import { stockItemName, useStockData } from './useStockData'

export function StockItemPage() {
  // Quien llega desde un aviso de una comida vuelve a ella y no a la lista.
  const origin = (useLocation().state as { back?: { to: string; label: string } } | null)?.back
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const { itemId = '' } = useParams()
  const { data, loadError, reload } = useStockData(householdId)
  const retry = () => void reload()
  const navigate = useNavigate()
  const { state } = useLocation()
  // El aviso vive aquí: las acciones se vuelven a montar cuando el envase cambia.
  const { busy, notice, finish, clear } = useFinish(reload)
  const noticeRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (notice && document.activeElement === document.body) noticeRef.current?.focus({ preventScroll: true })
  }, [notice])

  if (!data) {
    return (
      <>
        <BackLink to={ROUTES.stock} label="Stock" />
        {loadError ? <PlanLoadError message={loadError} onRetry={retry} /> : <StockItemSkeleton />}
      </>
    )
  }

  const item = data.items.find((candidate) => candidate.id === itemId)
  if (!item || !householdId) {
    return (
      <>
        {/* Quien llegó desde la ficha del alimento vuelve a ella al quedarse el envase a 0. */}
        <BackLink to={origin?.to ?? ROUTES.stock} label={origin?.label ?? 'Stock'} />
        <p className="text-body text-muted-foreground">Ya no está en el stock.</p>
        {/* «Deshacer» sigue a mano: al deshacer, el envase vuelve a esta pantalla. */}
        <FinishNoticeBar ref={noticeRef} notice={notice} onDismiss={clear} />
      </>
    )
  }

  const today = todayISO()
  const food = item.foodId === null ? undefined : data.foods.get(item.foodId)
  // Un plato no se junta con nada: su fila es él.
  const [row] = stockRowGroups([item], food)
  return (
    <>
      <BackLink to={origin?.to ?? stockLocationPath(item.location)} label={origin?.label ?? 'Stock'} />
      <PageHeader
        title={stockItemName(item, data)}
        subtitle={
          <span className="tabular-nums">
            {stockQuantityText(item, food, true)} · {LOCATION_LABEL[item.location]}
          </span>
        }
      />
      {loadError && <PlanLoadError message={loadError} onRetry={retry} />}
      <ul className="rounded-card bg-card shadow-recipiente dark:ring-1 dark:ring-border">
        <PackCard
          key={item.id}
          row={row}
          food={food}
          name={stockItemName(item, data)}
          amount={stockQuantity(item, food, true)}
          today={today}
          householdId={householdId}
          busy={busy.has(row.key)}
          finish={finish}
          reload={reload}
          // Se ha separado un envase del lote: lo abierto es otro envase.
          onOpened={(openedId) => void navigate(stockItemPath(openedId), { replace: true, state })}
        />
      </ul>
      <FinishNoticeBar ref={noticeRef} notice={notice} onDismiss={clear} />
    </>
  )
}

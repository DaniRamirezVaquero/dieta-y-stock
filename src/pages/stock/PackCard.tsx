import { ArrowLeftRight, ChevronDown, ChevronUp, Clock, PackageCheck, Pencil, Trash2, Utensils, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { DrawnCheck } from '@/components/DrawnCheck'
import { Fold } from '@/components/Fold'
import { SwapContent } from '@/components/SwapContent'
import { formatDayRecent } from '@/lib/dates'
import type { Food } from '@/lib/foods'
import { mealText } from '@/lib/packDraft'
import { gramsLabel, rowName, rowPack, rowQuantity, type StockRowGroup } from '@/lib/stockRows'
import { openDeadlineText, spoilState, startedText, type StockQuantity } from '@/lib/stockView'
import { cn } from '@/lib/utils'
import { DiscardPanel } from './DiscardPanel'
import { FinishPanel } from './FinishPanel'
import { FixPanel } from './FixPanel'
import { isUrgent } from './foodAmount'
import { MoveControl } from './MoveControl'
import { moveWithUndo } from './moveRequest'
import type { Finish } from './packActions'
import { QuantityAmount } from './QuantityAmount'
import { UsePanel } from './UsePanel'

type Action = 'use' | 'move' | 'discard' | 'fix'

type PackCardProps = {
  row: StockRowGroup
  food: Food | undefined
  // Nombre del alimento o del plato.
  name: string
  amount: StockQuantity
  today: string
  householdId: string
  busy: boolean
  finish: Finish
  reload: () => Promise<boolean>
  // Con varios envases la tarjeta se despliega al tocar su cabecera; sin esto, siempre desplegada.
  toggle?: { expanded: boolean; onToggle: () => void }
  onOpened?: (openedId: string) => void
  // Se ha acabado o tirado entero: tic, nombre tachado y la fila se pliega. `enter`: ha vuelto al deshacer.
  leaving?: boolean
  enter?: boolean
  // Se pliega toda su sección: la fila enseña el tic, pero no se pliega por su cuenta.
  withSection?: boolean
  onGone?: () => void
}

// Qué dice bajo el nombre: desde cuándo lleva abierto, cuánto pesa cada uno o para qué comida es.
function statusText(row: StockRowGroup, food: Food | undefined, today: string): string | null {
  const [item] = row.items
  if (item.dishId !== null) return `Hecho el ${formatDayRecent(item.createdAt.slice(0, 10), today)}`
  if (item.openedOn !== null || item.thawedOn) {
    const { deadline } = spoilState(item, food?.openDays ?? null, today)
    const started = startedText(item, today)
    return deadline === null || item.location === 'freezer' ? started : `${started} · ${openDeadlineText(deadline, today)}`
  }
  const { pack } = item
  if (pack) {
    const meal = pack.meal && pack.mealDate ? mealText({ meal: pack.meal, mealDate: pack.mealDate }) : null
    return [meal, pack.cut].filter(Boolean).join(' · ') || null
  }
  return row.count !== null && row.count > 1 ? `${gramsLabel(row.per)} cada uno` : null
}

// La tarjeta de un envase (#362), la misma en la ficha del alimento y en la del envase: cómo está, cuánto queda y,
// desplegada, «Usar» (o «Se acabó»), «Mover», «Tirar» y «Corregir», cada uno con su panel.
export function PackCard({ row, food, name, amount, today, householdId, busy, finish, reload, toggle, onOpened, leaving = false, enter = false, withSection = false, onGone }: PackCardProps) {
  const [action, setAction] = useState<Action | null>(null)
  const panelId = useId()
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const [item] = row.items
  const urgent = food !== undefined && row.items.some((each) => isUrgent(each, food, today))
  const status = statusText(row, food, today)
  const expanded = toggle?.expanded ?? true
  const byPack = food?.stockMode === 'by_pack'
  const total = amount.primary

  useEffect(() => {
    if (action) panel.current?.focus({ preventScroll: true })
  }, [action])

  // Al guardar, los datos cambian y el panel se cierra: lo escrito ya no vale.
  const version = `${rowQuantity(row)}-${item.location}-${item.openedOn}-${item.thawedOn}`
  const [seen, setSeen] = useState(version)
  if (seen !== version) {
    setSeen(version)
    setAction(null)
  }
  // Al deshacer a mitad, la fila vuelve recogida, no con el panel de antes.
  const [wasLeaving, setWasLeaving] = useState(leaving)
  if (wasLeaving !== leaving) {
    setWasLeaving(leaving)
    if (!leaving) setAction(null)
  }

  const actions: { key: Action; label: string; icon: LucideIcon }[] = [
    ...(food && byPack ? [{ key: 'use' as const, label: 'Se acabó', icon: PackageCheck }] : []),
    ...(food && food.stockMode === 'weighed' ? [{ key: 'use' as const, label: 'Usar', icon: Utensils }] : []),
    { key: 'move', label: 'Mover', icon: ArrowLeftRight },
    { key: 'discard', label: 'Tirar', icon: Trash2 },
    { key: 'fix', label: 'Corregir', icon: Pencil },
  ]
  const Chevron = expanded ? ChevronUp : ChevronDown
  const panelProps = { row, food, name, householdId, busy, finish }

  const heading = (
    <>
      {urgent && <Clock className="size-[18px] shrink-0 text-warning" strokeWidth={1.9} aria-hidden />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center">
          {leaving && (
            <span className="inline-block w-6 shrink-0 overflow-hidden text-primary transition-[width] duration-220 ease-enter motion-reduce:transition-none starting:w-0">
              <DrawnCheck className="[&_path]:[animation-duration:220ms]" />
            </span>
          )}
          <span id={titleId} className={cn('min-w-0 text-body font-[650] break-words', leaving && 'strike-in text-muted-foreground line-through')}>
            {rowName(row, food)}
          </span>
        </span>
        {status && (
          <span className={cn('text-label font-normal break-words', urgent ? 'text-warning-foreground' : 'text-muted-foreground')}>
            {status}
          </span>
        )}
      </span>
      {urgent && <span className="sr-only">Toca gastarlo</span>}
      <span className="shrink-0">
        <SwapContent swapKey={`${amount.primary}|${amount.secondary}`}>
          <QuantityAmount quantity={amount} />
        </SwapContent>
      </span>
      {toggle && <Chevron className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />}
    </>
  )
  const headingClass = 'flex min-h-14 w-full items-center gap-1.5 rounded-card px-3.5 py-2 text-left'

  return (
    <Fold
      as="li"
      data-pack
      out={leaving && !withSection}
      enter={enter}
      onGone={onGone}
      className="group/pack"
      innerClassName="flex flex-col border-b border-border group-last/pack:border-b-0"
    >
      {toggle ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={toggle.onToggle}
          className={cn(headingClass, 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring')}
        >
          {heading}
        </button>
      ) : (
        <div className={headingClass}>{heading}</div>
      )}
      {expanded && (
        <Fold out={leaving} quick innerClassName="flex flex-col gap-2 px-3 pb-3">
          <div role="group" aria-labelledby={titleId} className="flex gap-1.5">
            {actions.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                aria-expanded={action === key}
                aria-controls={action === key ? panelId : undefined}
                onClick={() => setAction(action === key ? null : key)}
                className={cn(
                  'flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-control border border-border text-label focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
                  action === key && 'border-transparent bg-secondary',
                  key === 'discard' && 'text-destructive',
                )}
              >
                <Icon className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
                <span className="max-w-full truncate">{label}</span>
              </button>
            ))}
          </div>
          {action && (
            <div ref={panel} id={panelId} tabIndex={-1} className="flex flex-col gap-2 pt-1 outline-none">
              {action === 'use' && food && byPack && <FinishPanel {...panelProps} food={food} />}
              {action === 'use' && food && !byPack && <UsePanel {...panelProps} food={food} total={total} />}
              {action === 'move' && (
                <MoveControl
                  item={row.items.length > 1 ? { ...item, quantity: rowQuantity(row) } : item}
                  food={food}
                  pack={rowPack(row, food)}
                  busy={busy}
                  onMove={(to, options) => moveWithUndo(finish, { householdId, items: row.items, food, name, to, options })}
                />
              )}
              {action === 'discard' && <DiscardPanel {...panelProps} total={total} />}
              {action === 'fix' && <FixPanel {...panelProps} reload={reload} onOpened={onOpened} />}
            </div>
          )}
        </Fold>
      )}
    </Fold>
  )
}

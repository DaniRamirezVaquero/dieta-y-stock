import { Minus, PackageX, Plus, Undo2 } from 'lucide-react'
import { ProductThumb } from '@/components/ProductThumb'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { LOCATION_LABEL } from '@/lib/catalogLabels'
import { formatDayRecent } from '@/lib/dates'
import type { Food } from '@/lib/foods'
import { formatNumber } from '@/lib/nutrition'
import type { StockItem } from '@/lib/stock'
import { reviewStep, stepQuantity } from '@/lib/stockReview'
import { afterFinishing, displayUnit, reviewQuantityText, isStarted } from '@/lib/stockView'
import { cn } from '@/lib/utils'
import { OpenedBadge } from './OpenedBadge'
import { REVIEW_THUMB_SIZE } from './PresenceReviewRow'

const BY_PACK_HINT = 'A ojo: márcalo solo cuando se acabe.'

type ReviewRowProps = {
  item: StockItem
  name: string
  food: Food | undefined
  // Cantidad del borrador (null = sin tocar).
  draft: number | null
  showLocation: boolean
  today: string
  disabled: boolean
  onChange: (quantity: number) => void
}

// Lo que mueve un toque: «1 ración», «1 lata» o «50 g».
function stepLabel(item: StockItem, food: Food | undefined, step: number): string {
  if (item.dishId !== null) return '1 ración'
  const unit = displayUnit(food)
  return unit && unit.grams === step ? `1 ${unit.name}` : `${formatNumber(step)} g`
}

// Fila de «Repasar el stock»: nombre y etiquetas a la izquierda; a la derecha, la cantidad entre − y +. Cada
// fila lleva su «Se acabó» y, si está cambiada, «Deshacer». No cambia nada hasta que se guarda.
export function ReviewRow({ item, name, food, draft, showLocation, today, disabled, onChange }: ReviewRowProps) {
  const step = reviewStep(item, food)
  const isDish = item.dishId !== null
  const quantity = draft ?? item.quantity
  const changed = draft !== null && draft !== item.quantity
  const finished = changed && quantity === 0
  const label = step === null ? '' : stepLabel(item, food, step)
  const up = step === null ? quantity : stepQuantity(quantity, step, 1, isDish)
  const shown = (value: number) => reviewQuantityText({ ...item, quantity: value }, food, step)
  // De un lote cerrado de lo que va a ojo, «Se acabó» gasta uno, igual que en la ficha del alimento.
  const left = food?.stockMode === 'by_pack' ? afterFinishing({ ...item, quantity }, food) : 0
  const finishText = left > 0 ? 'Se acabó uno' : 'Se acabó'

  return (
    <li
      className={cn(
        'flex flex-col gap-1 rounded-card px-3 py-2 shadow-recipiente dark:ring-1 dark:ring-border',
        changed ? 'bg-secondary' : 'bg-card',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          {!isDish && <ProductThumb url={food?.mercadonaProduct?.thumbnailUrl ?? null} size={REVIEW_THUMB_SIZE} fallback="none" />}
          <span className={cn('min-w-0 text-body font-[650]', finished && 'text-muted-foreground line-through')}>{name}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {step !== null && (
            <Button
              type="button"
              size="icon"
              variant="outline"
              title={`−${label}`}
              aria-label={`Quitar ${label} de ${name}`}
              disabled={disabled || quantity <= 0}
              onClick={() => onChange(stepQuantity(quantity, step, -1, isDish))}
            >
              <Minus strokeWidth={1.9} aria-hidden />
            </Button>
          )}
          <span className="text-quantity min-w-[4.75rem] text-center whitespace-nowrap tabular-nums">
            {finished ? <span className="text-body">Se acabó</span> : shown(quantity)}
          </span>
          {step !== null && (
            <Button
              type="button"
              size="icon"
              variant="outline"
              title={`+${label}`}
              aria-label={`Añadir ${label} a ${name}`}
              disabled={disabled || up === quantity}
              onClick={() => onChange(up)}
            >
              <Plus strokeWidth={1.9} aria-hidden />
            </Button>
          )}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="flex flex-wrap items-center gap-1">
          {showLocation && <Badge>{LOCATION_LABEL[item.location]}</Badge>}
          {isStarted(item) && (
            <OpenedBadge openedOn={item.openedOn} thawedOn={item.thawedOn} openDays={food?.openDays ?? null} today={today} />
          )}
          {isDish && <Badge>Hecho el {formatDayRecent(item.createdAt.slice(0, 10), today)}</Badge>}
          {changed ? (
            <span className="text-label tabular-nums">antes {shown(item.quantity)}</span>
          ) : step === null ? (
            <span className="text-label font-normal text-muted-foreground">
              {food ? BY_PACK_HINT : 'Sin ficha en el catálogo: solo puedes marcarlo como acabado.'}
            </span>
          ) : null}
        </span>
        <span className="ml-auto flex shrink-0">
          {changed && (
            <Button
              type="button"
              variant="ghost"
              disabled={disabled}
              aria-label={`Deshacer: ${name}`}
              onClick={() => onChange(item.quantity)}
            >
              <Undo2 strokeWidth={1.9} aria-hidden />
              Deshacer
            </Button>
          )}
          {!finished && (
            <Button
              type="button"
              variant="ghost"
              disabled={disabled || quantity === 0}
              aria-label={`${finishText}: ${name}`}
              onClick={() => onChange(left)}
            >
              <PackageX strokeWidth={1.9} aria-hidden />
              {finishText}
            </Button>
          )}
        </span>
      </div>
      <span className="sr-only" aria-live="polite">
        {changed ? `${name}: ${finished ? 'se acabó' : shown(quantity)}, antes ${shown(item.quantity)}` : ''}
      </span>
    </li>
  )
}

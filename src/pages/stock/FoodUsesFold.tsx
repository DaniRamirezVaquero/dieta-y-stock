import { ChevronDown, ChevronUp } from 'lucide-react'
import { useState } from 'react'
import { FoodUseRow } from '@/components/FoodUseRow'
import { Bar, SkeletonFrame, SoftBar } from '@/components/Skeleton'
import { Button } from '@/components/ui/button'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { dayLabel, usesSummary, type FoodUses } from '@/lib/foodUses'
import type { Food } from '@/lib/foods'
import { cn } from '@/lib/utils'
import type { FoodUsesState } from './useFoodUses'

const ROWS_SHOWN = 5
// A sangre dentro de la tarjeta, tras un separador (la tarjeta lleva `overflow-hidden`).
const BLEED = '-mx-3.5 -mb-3.5 border-t border-border'

function nextText({ after }: FoodUses): string {
  const next = after[0]
  if (!next) return ''
  const day = dayLabel(next.date).toLowerCase()
  const meal = next.meal === null ? 'en una comida puntual' : `en ${next.meal === 'lunch' || next.meal === 'breakfast' ? 'el' : 'la'} ${MEAL_LABEL[next.meal].toLowerCase()}`
  return ` La siguiente es el ${day}, ${meal}.`
}

type FoodUsesFoldProps = {
  food: Food
  state: FoodUsesState
  today: string
  open: boolean
  onToggle: () => void
  onRetry: () => void
}

// «Se gastan 150 g»: en qué comidas se gasta el alimento hasta la próxima compra, plegado de entrada.
export function FoodUsesFold({ food, state, today, open, onToggle, onRetry }: FoodUsesFoldProps) {
  const [all, setAll] = useState(false)

  if (state.status === 'loading') {
    return (
      <SkeletonFrame variant="food-uses" className={cn(BLEED, 'min-h-[68px] px-3.5 py-3')}>
        <div className="flex flex-col gap-2">
          <span className="flex items-center gap-2.5">
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Bar className="h-4 w-1/2" />
              <SoftBar className="h-3 w-3/4" />
            </span>
            <SoftBar className="h-4 w-20" />
          </span>
          <SoftBar className="h-2 w-full rounded-full" />
        </div>
      </SkeletonFrame>
    )
  }
  if (state.status === 'error') {
    return (
      <div className={cn(BLEED, 'flex items-center gap-3 px-3.5 py-2')}>
        <p role="alert" className="min-w-0 flex-1">
          No se ha podido mirar el plan.
        </p>
        <Button type="button" variant="outline" onClick={onRetry}>
          Reintentar
        </Button>
      </div>
    )
  }

  const { uses } = state
  const summary = usesSummary(uses, food)
  if (!summary) {
    return (
      <p className={cn(BLEED, 'flex flex-col px-3.5 py-3')}>
        <span className="font-[650]">No sale en ninguna comida</span>
        <span className="text-label font-normal text-muted-foreground tabular-nums">
          Hasta la compra del lunes {Number(uses.nextMonday.slice(8))}.{nextText(uses)}
        </span>
      </p>
    )
  }

  const { balance } = summary
  const Chevron = open ? ChevronUp : ChevronDown
  const shown = all ? uses.rows : uses.rows.slice(0, ROWS_SHOWN)
  const hidden = uses.rows.length - shown.length
  return (
    <div className={BLEED}>
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-15 w-full flex-col gap-2 px-3.5 py-3 text-left">
        <span className="flex w-full items-center gap-2.5">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-[650] tabular-nums">{summary.title}</span>
            <span className="text-label font-normal text-muted-foreground tabular-nums">{summary.detail}</span>
          </span>
          {balance && (
            <span
              className={cn(
                'shrink-0 font-bold whitespace-nowrap tabular-nums',
                balance.short && 'rounded-full bg-warning-soft px-2.5 py-0.5 text-warning-foreground',
              )}
            >
              {balance.text}
            </span>
          )}
          <Chevron className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
        </span>
        {balance && !balance.short && (
          <span aria-hidden className="block h-2 w-full overflow-hidden rounded-full bg-secondary">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${balance.spentPct}%` }} />
          </span>
        )}
      </button>
      {open && (
        <>
          <ul className="border-t border-border">
            {shown.map((row) => (
              <FoodUseRow key={row.key} row={row} today={today} />
            ))}
          </ul>
          {hidden > 0 && (
            <button type="button" onClick={() => setAll(true)} className="min-h-11 w-full border-t border-border px-3.5 text-left font-[650] text-primary">
              Ver {hidden} más
            </button>
          )}
          {uses.after.length > 0 && (
            <div className="border-t border-border bg-background">
              <p className="px-3.5 pt-3 text-label text-muted-foreground">Después de la compra del lunes (no cuenta arriba)</p>
              <ul>
                {uses.after.map((row) => (
                  <FoodUseRow key={row.key} row={row} today={today} />
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  )
}

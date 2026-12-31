import { ChevronDown, Info, PackageOpen } from 'lucide-react'
import { Fragment, useId, useState, type ReactNode } from 'react'
import type { StorageLocation } from '@/lib/catalogLabels'
import { cn } from '@/lib/utils'
import { foldText } from './mealStockGroups'

export type InfoNotice = {
  key: string
  node: ReactNode
  // Si es una fila de envases abiertos: dónde y cuántos, para resumirlas.
  opened?: { location: StorageLocation; count: number }
}

// El pie de la tarjeta de comida: a la vista lo que pide actuar; lo que solo informa, plegado en una línea si hay más
// de uno. Sin avisos no se ve nada (`empty:hidden`, porque cada urgente decide solo si sale).
export function MealNoticeBlock({ children, info = [], hasUrgent = false }: { children?: ReactNode; info?: InfoNotice[]; hasUrgent?: boolean }) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  const folds = info.length > 1
  const Icon = info.every((item) => item.opened) ? PackageOpen : Info
  return (
    <div data-testid="meal-notices" className="-mb-1.5 flex flex-col border-t border-border pt-1 empty:hidden">
      {children}
      {folds && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((value) => !value)}
          className="flex min-h-11 w-full items-center gap-2.5 rounded-inner text-left text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          <Icon className="size-[18px] shrink-0" strokeWidth={1.9} aria-hidden />
          <span className="min-w-0 flex-1 text-[13.5px] leading-snug break-words tabular-nums">{foldText(info, hasUrgent)}</span>
          <ChevronDown className={cn('size-[18px] shrink-0 transition-transform', open && 'rotate-180')} strokeWidth={1.9} aria-hidden />
        </button>
      )}
      {info.length > 0 && (
        <div id={listId} hidden={folds && !open} className={cn((!folds || open) && 'flex flex-col')}>
          {(!folds || open) && info.map((item) => <Fragment key={item.key}>{item.node}</Fragment>)}
        </div>
      )}
    </div>
  )
}

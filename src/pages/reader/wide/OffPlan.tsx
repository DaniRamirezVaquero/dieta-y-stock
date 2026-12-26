import type { OffPlanItem } from '@/lib/readerView'
import { whole, shortWeekday } from './format'
import { cn } from '@/lib/utils'
import { Chip, FOCUS } from './ui'

const kcalText = (item: OffPlanItem) => (item.kcal === null ? '–' : `${item.approx ? '≈ ' : ''}${whole(item.kcal)}`)

// Lo que se salió del plan, de más a menos kcal; tocar uno lleva a su día.
export function OffPlanList({ items, onPick, className, roomy = false }: { items: readonly OffPlanItem[]; onPick: (date: string) => void; className?: string; roomy?: boolean }) {
  if (items.length === 0) return <p className="text-body text-muted-foreground">No se ha salido del plan en estos días.</p>
  return (
    <ul className={cn('grid content-start gap-x-4', className)}>
      {items.map((item) => (
        <li key={item.key} className="min-w-0 border-t">
          <button type="button" onClick={() => onPick(item.date)} className={cn('grid w-full grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-x-2.5 text-left', FOCUS, roomy ? 'min-h-[54px]' : 'min-h-[47px]')}>
            <Chip state={item.state} />
            <span className="min-w-0">
              <span className="block text-sm leading-[1.3] font-[650] [overflow-wrap:anywhere]">
                {item.name}
              </span>
              <span className="block text-[12.5px] leading-tight text-muted-foreground tabular-nums">
                {shortWeekday(item.date)} · {item.where}
              </span>
            </span>
            <span className="text-sm font-bold whitespace-nowrap tabular-nums">
              {kcalText(item)}
              <span className="text-xs font-semibold text-muted-foreground"> kcal</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

import { offPlanCountText, STATE_LABEL, type OffPlanItem } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { int, shortWeekday } from './format'
import { FOCUS } from './styles'
import { Card, MarkChip, Note } from './ui'

export function OffPlanList({ items, onDay }: { items: readonly OffPlanItem[]; onDay: (day: string) => void }) {
  if (items.length === 0) {
    return (
      <Card>
        <Note>Nada fuera del plan en estos días.</Note>
      </Card>
    )
  }
  return (
    <Card className="pt-3 pb-1">
      <div className="pb-[9px]">
        <h2 className="text-base leading-tight font-bold">{offPlanCountText(items)}</h2>
        <Note>De más a menos kcal. Las libres, al final: son de la dieta</Note>
      </div>
      <ul>
        {items.map((item) => (
          <li key={item.key} className="border-t border-border">
            <button type="button" onClick={() => onDay(item.date)} aria-haspopup="dialog" className={cn('grid min-h-12 w-full grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-2.5 py-1 text-left', FOCUS)}>
              <MarkChip state={item.state} />
              <span className="min-w-0">
                <span className="block text-sm leading-tight font-[650] [overflow-wrap:anywhere]">{item.name}</span>
                <span className="block text-[13px] leading-[1.3] text-muted-foreground tabular-nums">
                  <span className="sr-only">{STATE_LABEL[item.state]}, </span>
                  {shortWeekday(item.date)} · {item.where}
                </span>
              </span>
              <span className="text-sm font-bold whitespace-nowrap tabular-nums">
                {item.kcal !== null && (
                  <>
                    {item.approx && '≈ '}
                    {int(item.kcal)}
                    <span className="text-xs font-semibold text-muted-foreground"> kcal</span>
                  </>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

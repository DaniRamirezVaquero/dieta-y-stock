import { CircleCheck, CircleAlert } from 'lucide-react'
import { Link } from 'react-router'
import type { WeekCheckItem } from '@/lib/planWeekStatus'
import { ROUTES } from '@/routes/paths'

type WeekCheckProps = { items: WeekCheckItem[]; onGoToMeal: (date: string, meal: string) => void }

const ITEM_BUTTON =
  'inline min-h-11 py-1 text-left font-[650] underline decoration-1 underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

// Una línea de estado, no un panel: «Semana lista» o lo que queda por decidir, cada cosa tocable hasta su sitio. No
// avisa ni insiste: si se deja así, sigue siendo solo esta línea.
export function WeekCheck({ items, onGoToMeal }: WeekCheckProps) {
  if (items.length === 0) {
    return (
      <p role="status" className="flex items-center gap-2 text-body text-muted-foreground">
        <CircleCheck className="size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
        Semana lista
      </p>
    )
  }
  return (
    <div role="status" className="flex items-start gap-2 text-body text-muted-foreground">
      <CircleAlert className="mt-3 size-5 shrink-0 text-warning" strokeWidth={1.9} aria-hidden />
      <p className="flex flex-wrap items-center gap-x-1.5">
        <span>{items.length === 1 ? 'Queda 1 cosa:' : `Quedan ${items.length} cosas:`}</span>
        {items.map((item, index) => (
          <span key={item.id} className="inline-flex items-center gap-x-1.5">
            {item.to.kind === 'import' ? (
              <Link to={ROUTES.importDiet} className={ITEM_BUTTON}>
                {item.text}
              </Link>
            ) : (
              <button type="button" className={ITEM_BUTTON} onClick={() => item.to.kind === 'meal' && onGoToMeal(item.to.date, item.to.meal)}>
                {item.text}
              </button>
            )}
            {index < items.length - 1 && <span aria-hidden>·</span>}
          </span>
        ))}
      </p>
    </div>
  )
}

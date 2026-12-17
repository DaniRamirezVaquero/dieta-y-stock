import { Info, TriangleAlert } from 'lucide-react'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { lookalikeFoods } from '@/lib/lookalikeFoods'
import type { NamedFood } from './useHouseholdFoods'

const DEBOUNCE_MS = 300

type SimilarFoodsNoticeProps = {
  name: string
  foods: NamedFood[]
  excludeId?: string
  linkTo?: (id: string) => string
}

function useDebounced(value: string): string {
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [value])
  return debounced
}

function FoodName({ food, linkTo }: { food: NamedFood; linkTo?: (id: string) => string }): ReactNode {
  if (!linkTo) return `«${food.name}»`
  return (
    <Link to={linkTo(food.id)} className="inline-flex min-h-11 items-center font-medium underline underline-offset-2">
      «{food.name}»
    </Link>
  )
}

function Names({ foods, linkTo }: { foods: NamedFood[]; linkTo?: (id: string) => string }) {
  return foods.map((food, index) => (
    <Fragment key={food.id}>
      {index > 0 && ', '}
      <FoodName food={food} linkTo={linkTo} />
    </Fragment>
  ))
}

// Aviso de duplicados al escribir el nombre. Región `aria-live` siempre montada y sin `role` (la ficha ya tiene un
// `role="status"`); vacía no ocupa hueco.
export function SimilarFoodsNotice({ name, foods, excludeId, linkTo }: SimilarFoodsNoticeProps) {
  const typed = useDebounced(name)
  const { exact, similar } = lookalikeFoods(typed, foods, { excludeId })

  return (
    <div aria-live="polite" className="flex flex-col gap-2 empty:-mb-2">
      {exact && (
        <div className="flex items-start gap-2 rounded-card bg-warning-soft p-3 text-body text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p>
              <strong>Ya tienes «{exact.name}».</strong> Si es el mismo, ábrelo en vez de crear otro.
            </p>
            {linkTo && (
              <Button asChild variant="outline" className="self-start">
                <Link to={linkTo(exact.id)}>Abrir «{exact.name}»</Link>
              </Button>
            )}
          </div>
        </div>
      )}
      {similar.length > 0 && (
        <p className="flex items-start gap-2 text-body text-muted-foreground">
          <Info className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span>
            Ya tienes alimentos parecidos: <Names foods={similar} linkTo={linkTo} />.
          </span>
        </p>
      )}
    </div>
  )
}

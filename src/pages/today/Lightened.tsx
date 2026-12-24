import { Feather } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import type { MealType } from '@/lib/dietLabels'
import type { DayPerson } from '@/lib/dayView'
import { confirmMealPath, FOR_ME } from '@/routes/paths'
import type { CompensationActions } from './useCompensation'

// Lo de «Hoy» para una comida aligerada (issue 108).

// Lo que la tarjeta de comida necesita saber: de quién es la compensación y cómo deshacerla.
export type Lightened = { userId: string; actions: CompensationActions }

type BarProps = {
  // Quienes se ven con esta comida aligerada.
  people: DayPerson[]
  // Con más de una persona a la vista, la etiqueta dice de quién.
  named: boolean
  meal: MealType
  light?: Lightened
}

export function LightenedBar({ people, named, meal, light }: BarProps) {
  if (people.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      {people.map(({ member }) => (
        <div key={member.userId} className="flex min-h-11 flex-wrap items-center justify-between gap-x-2">
          <Badge className="h-auto max-w-full whitespace-normal">
            <Feather strokeWidth={1.9} aria-hidden />
            {named ? `Aligerada · ${member.displayName}` : 'Aligerada'}
          </Badge>
          {light?.userId === member.userId && light.actions.undoable.includes(meal) && (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 text-primary"
              disabled={light.actions.busy}
              onClick={() => void light.actions.undoMeal(meal)}
            >
              Volver a lo normal
            </Button>
          )}
        </div>
      ))}
    </div>
  )
}

type CardProps = {
  meal: MealType
  date: string
  label: string
  // El plato que tocaba.
  dish: string
  light?: Lightened
  mine: boolean
  confirmable: boolean
}

// La merienda quitada: plegada para siempre, con lo que aún se puede hacer en su «⋯».
export function DroppedMealCard({ meal, date, label, dish, light, mine, confirmable }: CardProps) {
  const person = mine ? FOR_ME : undefined
  const items: RowMenuItem[] = [
    ...(light?.actions.undoable.includes(meal)
      ? [{ label: 'Volver a lo normal', srName: '', onSelect: () => void light.actions.undoMeal(meal) }]
      : []),
    ...(confirmable
      ? [
          { label: 'Otra cosa', srName: '', to: confirmMealPath(date, meal, { mode: 'otra' as const, person }) },
          { label: 'Fuera', srName: '', to: confirmMealPath(date, meal, { mode: 'fuera' as const, person }) },
        ]
      : []),
  ]
  return (
    <article id={`meal-${date}-${meal}`} className="flex items-start gap-1 rounded-card bg-secondary p-3.5 dark:ring-1 dark:ring-border">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-muted-foreground ring-[1.5px] ring-border ring-inset">
        <Feather className="size-5" strokeWidth={1.9} aria-hidden />
      </span>
      <div className="ml-2 flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-label tabular-nums text-muted-foreground">{label}</span>
        <span className="text-body font-[650] break-words text-muted-foreground line-through decoration-[1.5px]">{dish}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] leading-snug text-muted-foreground">
          <Badge className="bg-card">Quitada</Badge>
          hoy no te hace falta
        </span>
      </div>
      {items.length > 0 && <RowMenu name={label} label="Más acciones de esta comida" items={items} />}
    </article>
  )
}

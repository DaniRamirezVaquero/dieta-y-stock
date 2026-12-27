import { Snowflake } from 'lucide-react'
import { useRef, useState } from 'react'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { useHeightTransition } from '@/components/useHeightTransition'
import type { MealType } from '@/lib/dietLabels'
import type { DayPerson } from '@/lib/dayView'
import { confirmMealPath, FOR_ME } from '@/routes/paths'
import { cn } from '@/lib/utils'
import { MealToggle } from './MealToggle'
import { PanelShell } from './PanelShell'
import { PersonRows } from './PersonRows'
import type { PersonMealState } from './personState'
import { MEAL_NOTICE_CLASS } from './mealNoticeClass'
import type { CompensationActions } from './useCompensation'

// Lo de «Hoy» para una comida aligerada (issue 108).

// Lo que la tarjeta de comida necesita saber: de quién es la compensación y cómo deshacerla.
export type Lightened = {
  userId: string
  actions: CompensationActions
  // La cena sustituida de quien mira: el plato que tocaba y lo suyo que ya está descongelado.
  substituted?: { original: string; thawed: string[] }
}

type UndoProps = { userId: string; meal: MealType; light?: Lightened; className?: string }

// Dentro del panel de esa persona: deshacer lo que se le aligeró en esta comida.
export function BackToNormal({ userId, meal, light, className }: UndoProps) {
  if (light?.userId !== userId || !light.actions.undoable.includes(meal)) return null
  return (
    <Button
      type="button"
      variant="ghost"
      className={cn('min-h-11 self-start px-1 text-primary', className)}
      disabled={light.actions.busy}
      onClick={() => void light.actions.undoMeal(meal)}
    >
      Volver a lo normal
    </Button>
  )
}

const ownSubstitution = (people: DayPerson[], meal: MealType, light?: Lightened) =>
  people.some((item) => item.member.userId === light?.userId && item.substituted?.includes(meal)) ? light?.substituted : undefined

type NoteProps = { people: DayPerson[]; meal: MealType; light?: Lightened }

// Lo descongelado para la cena que ya no se va a comer.
export function ThawedLeftover({ people, meal, light }: NoteProps) {
  const own = ownSubstitution(people, meal, light)
  if (!own || own.thawed.length === 0) return null
  return (
    <div data-meal-notice className={MEAL_NOTICE_CLASS}>
      <Notice
        icon={Snowflake}
        title={`Ya descongelado: ${own.thawed.join(', ').toLocaleLowerCase('es')}`}
        detail="Gástalo mañana o vuelve a congelarlo."
      />
    </div>
  )
}

export function InsteadOf({ people, meal, light }: NoteProps) {
  const own = ownSubstitution(people, meal, light)
  if (!own) return null
  return (
    <p className="text-label font-normal break-words text-muted-foreground">
      En lugar de: {own.original}. Lo que no uses sigue en tu stock.
    </p>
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
  // Quienes se ven: todos la tienen quitada.
  people: DayPerson[]
  confirmable: boolean
}

// La merienda quitada para todos los que se ven: la misma tarjeta, con su fila y lo que aún se puede hacer en el «⋯».
export function DroppedMealCard({ meal, date, label, dish, light, mine, people, confirmable }: CardProps) {
  const [open, setOpen] = useState(false)
  const card = useRef<HTMLElement>(null)
  useHeightTransition(card, String(open))
  const cardId = `meal-${date}-${meal}`
  const bodyId = `${cardId}-body`
  const person = mine ? FOR_ME : undefined
  const items: RowMenuItem[] = confirmable
    ? [
        { label: 'Otra cosa', srName: '', to: confirmMealPath(date, meal, { mode: 'otra' as const, person }) },
        { label: 'Fuera', srName: '', to: confirmMealPath(date, meal, { mode: 'fuera' as const, person }) },
      ]
    : []
  const state: PersonMealState = { kind: 'light', text: 'Quitada', kcal: null, estimated: false, macros: null, note: null }
  const rows = people.map((item) => ({
    userId: item.member.userId,
    name: item.member.displayName,
    person: item.person,
    state: { ...state, text: mine ? 'Quitada' : 'quitada' },
  }))
  return (
    <article ref={card} id={cardId} className="relative flex flex-col gap-2.5 rounded-card bg-secondary p-3.5 dark:ring-1 dark:ring-border">
      <MealToggle
        expanded={open}
        label={label}
        isNow={false}
        title={dish}
        struck
        controls={bodyId}
        onToggle={() => setOpen((current) => !current)}
        menu={items.length > 0 ? <RowMenu name={label} label="Más acciones de esta comida" items={items} /> : undefined}
      />
      {!open && <PersonRows rows={rows} mine={mine} />}
      {open && (
        <div id={bodyId} className="flex flex-col gap-2">
          {rows.map((row) => (
            <PanelShell key={row.userId} name={row.name} person={row.person} state={row.state} mine={mine} tinted>
              <p className="text-body text-muted-foreground">Hoy no te hace falta</p>
              <BackToNormal userId={row.userId} meal={meal} light={light} />
            </PanelShell>
          ))}
        </div>
      )}
    </article>
  )
}

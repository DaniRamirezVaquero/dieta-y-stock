import { cn } from '@/lib/utils'
import { KcalText } from './KcalText'
import { PersonCircle } from './PersonCircle'
import type { PersonMealState } from './personState'
import { STRUCK } from './struck'

export type PersonRow = {
  userId: string
  name: string
  person: 1 | 2
  state: PersonMealState
  // Solo cuando no todos comen lo mismo: su plato.
  dish?: string
  struck?: boolean
}

// La tarjeta plegada: una fila por persona con su círculo. En «Mi día» sin nombre: es quien mira.
export function PersonRows({ rows, mine }: { rows: PersonRow[]; mine: boolean }) {
  return (
    <ul className="flex flex-col gap-2">
      {rows.map(({ userId, name, person, state, dish, struck }) => (
        <li key={userId} className="flex items-center gap-2">
          <PersonCircle person={person} kind={state.kind} />
          <span className="flex min-w-0 flex-col">
            {dish && <span className={cn('truncate text-body font-[650]', struck && STRUCK)}>{dish}</span>}
            <span className="text-body tabular-nums text-muted-foreground">
              {!mine && <span className={dish ? undefined : 'font-[650] text-foreground'}>{name}</span>}
              {/* El punto va pegado a lo que le precede: si la línea se parte, no empieza por «·». */}
              {!mine && '\u00a0· '}
              <span className={mine && !dish ? 'font-[650] text-foreground' : undefined}>{state.text}</span>
              {state.kcal !== null && (
                <>
                  {'\u00a0· '}
                  <KcalText kcal={state.kcal} estimated={state.estimated} />
                </>
              )}
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { KcalText } from './KcalText'
import { PersonCircle } from './PersonCircle'
import type { PersonMealState } from './personState'

type Props = {
  name: string
  person: 1 | 2
  state: PersonMealState
  // En «Mi día» el panel no repite el nombre.
  mine: boolean
  // Lo que sigue al estado; por defecto, las kcal registradas.
  kcal?: ReactNode
  // Con dos paneles de lo pendiente, la cabecera se queda en las kcal.
  hideText?: boolean
  // La tarjeta está terminada (teñida): los paneles van sobre superficie para no fundirse con ella.
  tinted: boolean
  busy?: boolean
  children?: ReactNode
}

// El panel de una persona con la tarjeta abierta, a todo el ancho: en la cabecera, círculo, nombre y estado a la izquierda
// y las kcal a la derecha; debajo, lo suyo.
export function PanelShell({ name, person, state, mine, kcal, hideText, tinted, busy, children }: Props) {
  const figure = kcal ?? (state.kcal !== null ? <KcalText kcal={state.kcal} estimated={state.estimated} /> : null)
  const text = hideText && figure ? null : state.text
  return (
    <div
      role="group"
      aria-label={name}
      aria-busy={busy}
      className={cn('flex min-w-0 flex-col gap-1.5 rounded-inner p-3', tinted ? 'bg-card' : 'bg-secondary')}
    >
      <div className="flex items-center gap-2 tabular-nums">
        <PersonCircle person={person} kind={state.kind} />
        <span className="min-w-0 flex-1 break-words">
          {!mine && <span className="text-body font-[650]">{name}</span>}
          {!mine && text && <span className="text-label font-normal text-muted-foreground"> · </span>}
          {text && <span className={mine ? 'text-body font-[650]' : 'text-label font-normal text-muted-foreground'}>{text}</span>}
        </span>
        {figure && <span className="shrink-0 text-right text-body font-[650]">{figure}</span>}
      </div>
      {children}
    </div>
  )
}

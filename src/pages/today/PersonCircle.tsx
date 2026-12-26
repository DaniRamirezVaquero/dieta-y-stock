import { cn } from '@/lib/utils'
import { STATE_ICON, type StateKind } from './choiceIcons'

const SOFT_COLOR = { 1: 'bg-person-1/15 text-person-1', 2: 'bg-person-2/15 text-person-2' } as const

// El círculo de 28 px de una persona, en su color suave, con el icono de lo que hizo. El nombre o el texto van al lado.
export function PersonCircle({ person, kind }: { person: 1 | 2; kind: StateKind }) {
  const Icon = STATE_ICON[kind]
  return (
    <span data-choice={kind} className={cn('flex size-7 shrink-0 items-center justify-center rounded-full', SOFT_COLOR[person])}>
      <Icon className="size-4" strokeWidth={2.2} aria-hidden />
    </span>
  )
}

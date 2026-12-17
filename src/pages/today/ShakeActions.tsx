import { ArrowDownToLine, ArrowUpToLine, Check, GlassWater } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { todayISO } from '@/lib/dates'
import type { MealType } from '@/lib/dietLabels'
import type { MealConfirmation } from '@/lib/mealLogs'
import { moveText, pendingShake, shakeMove } from '@/lib/shakeMove'
import { cn } from '@/lib/utils'
import { confirmMealPath, FOR_ME } from '@/routes/paths'
import { doseText, type AdditionApi } from './useAdditions'
import type { DayPerson, DayView } from './useDayPortions'

type Props = {
  view: DayView
  meal: MealType
  confirmations: MealConfirmation[]
  date: string
  now: Date
  additions: AdditionApi
}

// «Mover a la merienda» / «Mover a media mañana» (fase 46): de un toque y solo ese día, bajo la fila del batido.
export function MoveShakeButton({ view, person, meal, confirmations, date, now, additions }: Props & { person: DayPerson }) {
  // El fallo es del hook de toda la tarjeta: solo lo enseña quien lo intentó.
  const [tried, setTried] = useState(false)
  const move = shakeMove(view, person, confirmations, date, todayISO(now))
  if (!move || move.from !== meal) return null
  const { displayName, userId } = person.member
  const text = moveText(move.to)
  const Icon = move.to === 'snack' ? ArrowDownToLine : ArrowUpToLine
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        disabled={additions.busy}
        aria-label={text.replace('Mover', `Mover el batido de ${displayName}`)}
        // En media pantalla («Casa») el texto baja de línea antes que salirse.
        className="h-auto min-h-11 max-w-full self-end px-1 text-right text-[13px] whitespace-normal text-primary hover:text-primary"
        onClick={() => {
          setTried(true)
          additions.move({ name: displayName, meal: move.to }, move, date, userId)
        }}
      >
        {/* El icono va dentro del texto: si baja a dos líneas, no se queda suelto en la otra punta. */}
        <span className="text-balance">
          <Icon className="mr-1 inline size-4 align-text-bottom" strokeWidth={2.2} aria-hidden />
          {text}
        </span>
      </Button>
      {tried && additions.error && (
        <p role="alert" className="text-body text-destructive">
          {additions.error}
        </p>
      )}
    </>
  )
}

// La comida está apuntada pero el batido no (la automática nunca lo apunta): sigue a la vista, con «Lo he tomado».
// `tinted`: la tarjeta ya está teñida (terminada) y el bloque va sobre superficie.
export function UnmarkedShakes({ people, mine, tinted, ...props }: Props & { people: DayPerson[]; mine: boolean; tinted: boolean }) {
  const { meal, date } = props
  // En «Casa» el batido puede ser de otra persona: el botón habla de ella.
  const taken = mine || people.length === 1 ? 'Lo he tomado' : 'Lo ha tomado'
  return people.map((person) => {
    const shake = pendingShake(person, props)
    if (!shake) return null
    const { displayName, userId } = person.member
    return (
      <div key={userId} className={cn('flex flex-col gap-1 rounded-inner p-2.5', tinted ? 'bg-card' : 'bg-secondary')}>
        <p className="flex items-center gap-1.5 text-body tabular-nums">
          <GlassWater className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
          <span className="min-w-0 break-words">
            <span className="font-[650]">{mine ? 'Batido' : `Batido de ${displayName}`}</span>
            <span className="text-muted-foreground">
              {' · '}
              {doseText(shake.grams)}
              {' · '}sin marcar
            </span>
          </span>
        </p>
        {/* El fallo de «Mover» baja a su propia línea para no separar los dos botones. */}
        <div className="flex flex-wrap items-center justify-end gap-2 [&_[role=alert]]:order-last [&_[role=alert]]:w-full">
          <MoveShakeButton person={person} {...props} />
          <Button asChild variant="outline" className="text-[13px]">
            <Link
              to={confirmMealPath(date, meal, { person: mine ? FOR_ME : userId, edit: true, shake: true })}
              aria-label={`${taken}: batido de ${displayName}`}
            >
              <Check className="size-4" strokeWidth={2.2} aria-hidden />
              {taken}
            </Link>
          </Button>
        </div>
      </div>
    )
  })
}

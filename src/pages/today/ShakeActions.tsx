import { ArrowDownToLine, ArrowUpToLine, Check, GlassWater } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { todayISO } from '@/lib/dates'
import type { MealType } from '@/lib/dietLabels'
import type { MealConfirmation } from '@/lib/mealLogs'
import { moveText, pendingShake, shakeMove } from '@/lib/shakeMove'
import { confirmMealPath, FOR_ME } from '@/routes/paths'
import { MEAL_NOTICE_CLASS } from './mealNoticeClass'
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
// Es un aviso más de la tarjeta; `tinted`: la tarjeta ya está teñida (terminada).
export function UnmarkedShakes({ people, mine, tinted, ...props }: Props & { people: DayPerson[]; mine: boolean; tinted: boolean }) {
  const { meal, date } = props
  // En «Casa» el batido puede ser de otra persona: el botón habla de ella.
  const taken = mine || people.length === 1 ? 'Lo he tomado' : 'Lo ha tomado'
  return people.map((person) => {
    const shake = pendingShake(person, props)
    if (!shake) return null
    const { displayName, userId } = person.member
    return (
      <div key={userId} data-meal-notice className={MEAL_NOTICE_CLASS}>
        <Notice
          icon={GlassWater}
          level="note"
          onCard={tinted}
          title={mine ? 'Batido' : `Batido de ${displayName}`}
          detail={`${doseText(shake.grams)} · sin marcar`}
        >
          {/* El fallo de «Mover» baja a su propia línea para no separar los dos botones. */}
          <div className="flex w-full flex-wrap items-center gap-2 [&_[role=alert]]:order-last [&_[role=alert]]:w-full">
            <Button asChild variant="outline" className="text-[13px]">
              <Link
                to={confirmMealPath(date, meal, { person: mine ? FOR_ME : userId, edit: true, shake: true })}
                aria-label={`${taken}: batido de ${displayName}`}
              >
                <Check className="size-4" strokeWidth={2.2} aria-hidden />
                {taken}
              </Link>
            </Button>
            <MoveShakeButton person={person} {...props} />
          </div>
        </Notice>
      </div>
    )
  })
}

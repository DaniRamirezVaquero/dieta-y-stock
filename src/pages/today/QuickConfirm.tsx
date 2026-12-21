import { ArrowLeftRight, MapPin, SkipForward } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import type { MenuEntry } from '@/lib/dayMenu'
import { mealWithArticle } from '@/lib/dietLabels'
import { undoMealConfirmation } from '@/lib/mealLogs'
import { success } from '@/lib/result'
import { confirmMealPath, FOR_ME } from '@/routes/paths'
import { DirectConfirm, type DirectStatus } from './DirectConfirm'
import type { AdditionNotice } from './useAdditions'
import type { DayView } from './useDayPortions'

export type QuickConfirmContext = {
  householdId: string
  view: DayView
  // «Hoy» enseña lo apuntado con su «Deshacer» y recarga el día.
  onNotice: (notice: AdditionNotice) => void
  onChanged: () => void
}

// Ficha con icono sobre el texto; sin altura fija para que el texto largo no se monte sobre nada.
const TILE = 'h-auto min-h-16 flex-col gap-1 whitespace-normal px-1.5 py-2 text-center text-label leading-tight'

type Props = QuickConfirmContext & {
  entry: MenuEntry
  date: string
  // Solo esta persona; null = toda la casa que falta.
  only: string | null
  // Esa persona es quien mira («Mi día»): el formulario va con ?para=yo y se habla en primera persona.
  forMe?: boolean
  // En «Casa», de quién son estas opciones cuando no son de toda la casa: se nombra y se habla en tercera persona.
  personName?: string
  // Día sin plan (mejora 104): tres opciones directas y la salida discreta a lo del plan, sin «He comido esto».
  noPlan?: boolean
}

// Lo de una comida sin confirmar: «lo comido» y «otra cosa»/«fuera» abren el formulario (donde se ajustan las cantidades);
// «saltada» se apunta de un toque, con «Deshacer». En un día sin plan no hay plato que confirmar: «Comí otra cosa»
// en casa (descontando stock), «Comí fuera» con su formulario y «Me la salté», y discreto «al final comí lo del plan».
export function QuickConfirm({ householdId, view, entry, date, only, forMe, personName, noPlan = false, onNotice, onChanged }: Props) {
  const [sending, setSending] = useState<DirectStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { meal } = entry
  const mine = forMe ?? only !== null
  const person = mine ? FOR_ME : (only ?? undefined)
  const review = confirmMealPath(date, meal, { person })
  // Primera persona del singular («Mi día»), del plural (toda la casa) o tercera (una persona nombrada en «Casa»).
  const voice = personName ? 'third' : only === null ? 'plural' : 'singular'
  const labels = noPlan
    ? {
        other: { singular: 'Comí otra cosa', plural: 'Comimos otra cosa', third: 'Comió otra cosa' }[voice],
        away: { singular: 'Comí fuera', plural: 'Comimos fuera', third: 'Comió fuera' }[voice],
        skipped: { singular: 'Me la salté', plural: 'Nos la saltamos', third: 'Se la saltó' }[voice],
        plan: { singular: 'Al final comí lo del plan', plural: 'Al final comimos lo del plan', third: 'Al final comió lo del plan' }[voice],
      }
    : { other: 'Otra cosa', away: 'Fuera', skipped: 'Saltada', plan: '' }
  const named = (label: string) => (personName ? `${label} · ${personName}` : undefined)

  const skip = () => {
    setError(null)
    setSending('skipped')
  }

  const done = (userIds: string[]) => {
    setSending(null)
    const who = personName ? `${personName} se ha saltado` : voice === 'plural' ? 'os habéis saltado' : 'te has saltado'
    onNotice({
      message: `Apuntado que ${who} ${mealWithArticle(meal)}.`,
      undo: async () => {
        for (const userId of userIds) {
          const result = await undoMealConfirmation(householdId, date, meal, userId)
          if (result.error) return result
        }
        return success(null)
      },
    })
    onChanged()
  }

  const fail = (message: string) => {
    setSending(null)
    setError(message)
    // Si otro móvil se ha adelantado, la tarjeta tiene que enseñarlo.
    onChanged()
  }

  return (
    <>
      {!noPlan && (
        <>
          {/* En la práctica casi siempre se ajusta algo (quitar un alimento, retocar una cantidad), así que lo habitual
              abre la revisión en vez de confirmar a ciegas. */}
          <Button asChild className="w-full">
            <Link to={review}>{personName ? `Confirmar lo de ${personName}` : voice === 'plural' ? 'Hemos comido esto' : 'He comido esto'}</Link>
          </Button>
          <p className="text-label text-muted-foreground">Si no fue así:</p>
        </>
      )}
      <div className="grid grid-cols-3 gap-2">
        <Button asChild variant="outline" className={TILE}>
          <Link to={confirmMealPath(date, meal, { mode: 'otra', person })} aria-label={named(labels.other)}>
            <ArrowLeftRight aria-hidden />
            {labels.other}
          </Link>
        </Button>
        <Button asChild variant="outline" className={TILE}>
          <Link to={confirmMealPath(date, meal, { mode: 'fuera', person })} aria-label={named(labels.away)}>
            <MapPin aria-hidden />
            {labels.away}
          </Link>
        </Button>
        {/* Confirma al instante (con «Deshacer»): por eso va en tono suave, no como un igual de los otros dos. */}
        <Button
          type="button"
          variant="secondary"
          className={TILE}
          disabled={sending !== null}
          onClick={skip}
          aria-label={named(labels.skipped)}
        >
          <SkipForward aria-hidden />
          {sending === 'skipped' ? 'Guardando…' : labels.skipped}
        </Button>
      </div>
      {noPlan && (
        <Button asChild variant="ghost" className="min-h-11 w-full text-label text-muted-foreground">
          <Link to={confirmMealPath(date, meal, { mode: 'plan', person })} aria-label={named(labels.plan)}>
            {labels.plan}
          </Link>
        </Button>
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      {sending && (
        <DirectConfirm
          householdId={householdId}
          day={view}
          entry={entry}
          date={date}
          status={sending}
          only={only}
          onDone={done}
          onFail={fail}
        />
      )}
    </>
  )
}

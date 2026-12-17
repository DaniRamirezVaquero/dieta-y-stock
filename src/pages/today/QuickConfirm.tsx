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
  // Quien mira, en «Mi día»; null = toda la casa.
  only: string | null
}

// Lo de una comida sin confirmar: «lo comido» y «otra cosa»/«fuera» abren el formulario (donde se ajustan las cantidades);
// «saltada» se apunta de un toque, con «Deshacer».
export function QuickConfirm({ householdId, view, entry, date, only, onNotice, onChanged }: Props) {
  const [sending, setSending] = useState<DirectStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { meal } = entry
  const mine = only !== null
  const person = mine ? FOR_ME : undefined
  const review = confirmMealPath(date, meal, { person })

  const skip = () => {
    setError(null)
    setSending('skipped')
  }

  const done = (userIds: string[]) => {
    setSending(null)
    const who = mine ? 'te has saltado' : 'os habéis saltado'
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
      {/* En la práctica casi siempre se ajusta algo (quitar un alimento, retocar una cantidad), así que lo habitual
          abre la revisión en vez de confirmar a ciegas. */}
      <Button asChild className="w-full">
        <Link to={review}>{mine ? 'He comido esto' : 'Hemos comido esto'}</Link>
      </Button>
      <p className="text-label text-muted-foreground">Si no fue así:</p>
      <div className="grid grid-cols-3 gap-2">
        <Button asChild variant="outline" className={TILE}>
          <Link to={confirmMealPath(date, meal, { mode: 'otra', person })}>
            <ArrowLeftRight aria-hidden />
            Otra cosa
          </Link>
        </Button>
        <Button asChild variant="outline" className={TILE}>
          <Link to={confirmMealPath(date, meal, { mode: 'fuera', person })}>
            <MapPin aria-hidden />
            Fuera
          </Link>
        </Button>
        {/* Confirma al instante (con «Deshacer»): por eso va en tono suave, no como un igual de los otros dos. */}
        <Button type="button" variant="secondary" className={TILE} disabled={sending !== null} onClick={skip}>
          <SkipForward aria-hidden />
          {sending === 'skipped' ? 'Guardando…' : 'Saltada'}
        </Button>
      </div>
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

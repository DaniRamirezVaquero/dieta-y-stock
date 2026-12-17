import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import type { MenuEntry } from '@/lib/dayMenu'
import { mealWithArticle } from '@/lib/dietLabels'
import { draftKey, loadDraft } from '@/lib/mealEstimateStore'
import { undoMealConfirmation } from '@/lib/mealLogs'
import { success } from '@/lib/result'
import { confirmMealPath, FOR_ME } from '@/routes/paths'
import { DirectConfirm, type DirectStatus } from './DirectConfirm'
import { TEXT_LINK } from './textLink'
import type { AdditionNotice } from './useAdditions'
import type { DayView } from './useDayPortions'

export type QuickConfirmContext = {
  householdId: string
  view: DayView
  // «Hoy» enseña lo apuntado con su «Deshacer» y recarga el día.
  onNotice: (notice: AdditionNotice) => void
  onChanged: () => void
}

type Props = QuickConfirmContext & {
  entry: MenuEntry
  date: string
  // Quien mira, en «Mi día»; null = toda la casa.
  only: string | null
}

// Lo de una comida sin confirmar: apuntar lo del plan (o que se ha saltado) de un toque, y los caminos con formulario.
export function QuickConfirm({ householdId, view, entry, date, only, onNotice, onChanged }: Props) {
  const navigate = useNavigate()
  const [sending, setSending] = useState<DirectStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { meal } = entry
  const mine = only !== null
  const person = mine ? FOR_ME : undefined
  const review = confirmMealPath(date, meal, { person })

  const send = (status: DirectStatus) => {
    setError(null)
    // A medias de escribir qué se comió fuera: eso se termina en el formulario, no se apunta lo del plan encima.
    const drafting = view.people.some(
      (item) => (only === null || item.member.userId === only) && loadDraft(draftKey(item.member.userId, date, meal)) !== null,
    )
    if (status === 'eaten' && drafting) navigate(review)
    else setSending(status)
  }

  const done = (status: DirectStatus, userIds: string[]) => {
    setSending(null)
    const who = mine ? 'te has saltado' : 'os habéis saltado'
    onNotice({
      message: status === 'eaten' ? `Apuntado lo del plan en ${mealWithArticle(meal)}.` : `Apuntado que ${who} ${mealWithArticle(meal)}.`,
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
      <Button type="button" className="w-full" disabled={sending !== null} onClick={() => send('eaten')}>
        {sending === 'eaten' ? 'Guardando…' : mine ? 'He comido esto' : 'Hemos comido esto'}
      </Button>
      {/* Las otras respuestas, como botones de verdad: «otra cosa» y «fuera» abren formulario; «saltada» confirma al
          instante, por eso va aparte y a todo ancho, no como un tercer igual. */}
      <div className="grid grid-cols-2 gap-2">
        <Button asChild variant="outline" className="whitespace-normal">
          <Link to={confirmMealPath(date, meal, { mode: 'otra', person })}>{mine ? 'Comí otra cosa' : 'Comimos otra cosa'}</Link>
        </Button>
        <Button asChild variant="outline" className="whitespace-normal">
          <Link to={confirmMealPath(date, meal, { mode: 'fuera', person })}>{mine ? 'Comí fuera' : 'Comimos fuera'}</Link>
        </Button>
        <Button type="button" variant="outline" className="col-span-2" disabled={sending !== null} onClick={() => send('skipped')}>
          {sending === 'skipped' ? 'Guardando…' : mine ? 'Me la he saltado' : 'Nos la hemos saltado'}
        </Button>
      </div>
      <Link to={review} className={`${TEXT_LINK} text-label`}>
        Revisar antes
      </Link>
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
          onDone={(userIds) => done(sending, userIds)}
          onFail={fail}
        />
      )}
    </>
  )
}

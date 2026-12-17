import { useEffect, useRef } from 'react'
import type { MenuEntry } from '@/lib/dayMenu'
import { ConfirmMealForm } from './ConfirmMealForm'
import { useBatch } from './useBatch'
import type { DayView } from './useDayPortions'

const LOAD_FAILED = 'No se ha podido cargar la tanda de esta comida.'

export type DirectStatus = 'eaten' | 'skipped'

type Props = {
  householdId: string
  day: DayView
  entry: MenuEntry
  date: string
  status: DirectStatus
  // Quien mira, en «Mi día»; null = toda la casa.
  only: string | null
  onDone: (userIds: string[]) => void
  onFail: (message: string) => void
}

// Confirma sin salir de «Hoy»: es el formulario de confirmar sin pintar, así que guarda exactamente lo que guardaría
// al pulsar «Confirmar» sin tocar nada.
export function DirectConfirm({ householdId, day, entry, date, status, only, onDone, onFail }: Props) {
  const batch = useBatch(householdId, day, date, entry.meal, 0)
  const failed = batch.status === 'failed'
  const reported = useRef(false)
  useEffect(() => {
    if (!failed || reported.current) return
    reported.current = true
    onFail(LOAD_FAILED)
  }, [failed, onFail])

  if (batch.status !== 'ready') return null
  const confirmed = day.confirmations.find((item) => item.date === date && item.meal === entry.meal)?.logs ?? []
  return (
    <ConfirmMealForm
      householdId={householdId}
      day={day}
      entry={entry}
      date={date}
      batch={batch.batch}
      startAs={status === 'skipped' ? 'skipped' : null}
      confirmed={confirmed}
      only={only}
      mine={only !== null}
      back=""
      onStale={onFail}
      direct={{ onDone, onFail }}
    />
  )
}

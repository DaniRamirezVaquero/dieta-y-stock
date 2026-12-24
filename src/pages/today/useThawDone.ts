import { useEffect, useRef } from 'react'
import { canMoveDirectly, moveThawReminder } from '@/lib/thawMove'
import type { ThawReminder } from '@/lib/thawReminders'
import { cancelNotice } from '@/platform/nativeNotices'

type Inputs = {
  householdId: string | null
  // El día del aviso tocado; null si no se viene de «Ya lo saqué».
  date: string | null
  today: string
  reminders: ThawReminder[]
  onDone: (message: string) => void
}

export const THAW_DONE_FAILED = 'No se ha podido pasar todo a la nevera. Revisa la lista.'
export const THAW_DONE_CHOOSE = 'Elige en el congelador lo que falta.'

const listed = (names: string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`

// «Ya lo saqué» desde la notificación: pasa a la nevera lo de ese día con la misma lógica que la lista, una sola vez, y
// retira el aviso fijado. Un toque tardío (otro día, o ya movido) no mueve nada.
export function useThawDone({ householdId, date, today, reminders, onDone }: Inputs): void {
  const started = useRef(false)

  useEffect(() => {
    if (!householdId || !date || date < today || started.current) return
    const due = reminders.filter((reminder) => reminder.date === date)
    if (due.length === 0) return
    started.current = true
    void (async () => {
      const moved: string[] = []
      for (const reminder of due.filter(canMoveDirectly)) {
        if (!(await moveThawReminder(householdId, reminder))) return onDone(THAW_DONE_FAILED)
        moved.push(reminder.name)
      }
      const rest = due.length - moved.length
      if (rest === 0) await cancelNotice(`thaw-${date}`)
      const done = moved.length > 0 ? `${listed(moved)} pasado a la nevera.` : ''
      onDone([done, rest > 0 ? THAW_DONE_CHOOSE : ''].filter(Boolean).join(' '))
    })()
  }, [householdId, date, today, reminders, onDone])
}

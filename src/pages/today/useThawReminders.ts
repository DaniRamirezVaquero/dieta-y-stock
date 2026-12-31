import { useCallback, useEffect, useMemo, useState } from 'react'
import { addDays } from '@/lib/dates'
import type { DayView } from '@/lib/dayView'
import type { MealNeed } from '@/lib/mealNeeds'
import { fetchMealNeeds } from '@/lib/mealNeedsSync'
import { fetchNotificationSettings, type NotificationSettings } from '@/lib/notifications'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { onNeedsSynced } from '@/lib/scheduleSignal'
import type { MealTimes } from '@/lib/mealSchedule'
import { thawReminders, thawWindowDates, upcomingNeeds, type ThawReminder } from '@/lib/thawReminders'

type Loaded = { key: string; needs: MealNeed[]; settings: NotificationSettings }

type Inputs = {
  householdId: string | null
  userId: string | null
  today: string
  now: Date
  // Solo se calcula con el día de hoy ya cargado.
  view: Pick<DayView, 'stock' | 'catalog' | 'confirmations'> | null
  // Horario de comidas de quien mira; null mientras carga (entonces no se enseña nada).
  mealTimes: MealTimes | null
}

// Lo que hay que sacar del congelador para hoy (y, desde la hora del aviso, para mañana), según el stock de ahora.
// Es un recordatorio de ayuda, no una acción del usuario: si no se puede cargar lo que subió la casa o las preferencias,
// «Hoy» sigue sin el aviso (no debe taparlo; el push va aparte) y `failed` deja que «Pendientes» lo diga.
export function useThawReminders({ householdId, userId, today, now, view, mealTimes }: Inputs): { reminders: ThawReminder[]; loaded: boolean; failed: boolean; retry: () => void } {
  const active = householdId !== null && userId !== null && view !== null
  const key = `${householdId}|${userId}|${today}`
  const [loaded, setLoaded] = useState<Loaded | null>(() => recall(`thaw|${key}`))

  const [failedRun, setFailedRun] = useState<string | null>(null)
  // Lo leído puede ser de antes del último cambio del plan: se vuelve a leer al acabar de subirse.
  const [synced, setSynced] = useState(0)
  useEffect(() => onNeedsSynced(() => setSynced((count) => count + 1)), [])
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  const run = `${key}|${synced}|${attempt}`

  useEffect(() => {
    if (!householdId || !userId || !active) return
    let ignore = false
    const { isCurrent } = watchWrites()
    Promise.all([fetchMealNeeds(householdId, today, addDays(today, 1)), fetchNotificationSettings(householdId, userId)])
      .then(([needs, settings]) => {
        if (ignore) return
        if (!needs.data || !settings.data) return setFailedRun(run)
        const next = { key, needs: needs.data, settings: settings.data }
        remember(`thaw|${key}`, next, isCurrent)
        setLoaded(next)
        setFailedRun(null)
      })
      .catch(() => {
        if (!ignore) setFailedRun(run)
      })
    return () => {
      ignore = true
    }
  }, [householdId, userId, active, today, key, run])

  const stock = view?.stock
  const catalog = view?.catalog
  const confirmations = view?.confirmations
  const reminders = useMemo(() => {
    if (!loaded || loaded.key !== key || !stock || !catalog || !confirmations || !mealTimes) return []
    if (!loaded.settings.thawEnabled) return []
    // De hoy solo cuentan las comidas que aún no han llegado ni se han confirmado.
    const open = upcomingNeeds(loaded.needs, {
      today,
      now,
      times: mealTimes,
      confirmed: confirmations.map((item) => item.meal),
    })
    return thawReminders(open, stock, catalog, thawWindowDates(today, now, loaded.settings.thawTime))
  }, [loaded, key, stock, catalog, confirmations, mealTimes, today, now])
  // También cuenta como cargado si falló: quien espera para pintar no se queda colgado.
  const failed = failedRun === run
  return { reminders, loaded: loaded?.key === key || failed, failed, retry }
}

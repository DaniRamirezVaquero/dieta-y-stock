import { useEffect } from 'react'
import { useAuth } from '@/auth/useAuth'
import { todayISO } from '@/lib/dates'
import { syncBackground } from '@/lib/backgroundSync'
import { onPlanChanged } from '@/lib/scheduleSignal'
import type { Result } from '@/lib/result'
import { whenUncovered } from '@/lib/splash'

// Tras un cambio del plan o la dieta, se espera un poco por si vienen más.
export const SYNC_DEBOUNCE_MS = 2000
// Al volver a la app solo se resincroniza si han pasado al menos estos minutos desde la última vez.
export const SYNC_MIN_INTERVAL_MS = 10 * 60_000

type MealNeedsSyncProps = { sync?: (householdId: string, today: string) => Promise<Result<null>> }

// Sin interfaz: mantiene en el servidor lo que calcula la app (`syncBackground`): lo que lleva cada comida de los próximos
// días, que es de lo que salen los avisos, lo que se apunta solo y la propuesta de kcal. Sincroniza al abrir la app (cuando se va la pantalla de carga: antes competiría con lo que se está abriendo), al volver a ella y 2 s después de cada cambio del plan o la dieta.
export function MealNeedsSync({ sync = syncBackground }: MealNeedsSyncProps) {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined

  useEffect(() => {
    if (!householdId) return
    // Todo el estado es de esta ejecución del efecto: al cambiar de casa, la sincronización en curso de la anterior
    // no bloquea ni confunde a la nueva.
    let stopped = false
    let inFlight = false
    // Hubo un cambio mientras se sincronizaba: hay que repetir al acabar.
    let dirty = false
    let lastSyncAt = 0
    let lastSyncDay = ''
    let debounce: ReturnType<typeof setTimeout> | null = null

    async function run() {
      if (inFlight) {
        dirty = true
        return
      }
      inFlight = true
      const day = todayISO()
      try {
        const { error } = await sync(householdId as string, day)
        // Un fallo no se muestra: queda sin actualizar y se reintenta en el siguiente disparo.
        if (!error) {
          lastSyncAt = Date.now()
          lastSyncDay = day
        }
      } finally {
        inFlight = false
      }
      if (dirty && !stopped) {
        dirty = false
        void run()
      }
    }

    function onVisible() {
      if (document.visibilityState !== 'visible') return
      // También si ha pasado la medianoche con la app abierta: la ventana «hoy … hoy + 7» ya es otra.
      if (Date.now() - lastSyncAt >= SYNC_MIN_INTERVAL_MS || todayISO() !== lastSyncDay) void run()
    }

    const stopListening = onPlanChanged(() => {
      if (debounce) clearTimeout(debounce)
      debounce = setTimeout(() => void run(), SYNC_DEBOUNCE_MS)
    })
    document.addEventListener('visibilitychange', onVisible)
    const cancelFirst = whenUncovered(() => {
      if (!inFlight && lastSyncAt === 0) void run()
    })

    return () => {
      stopped = true
      cancelFirst()
      if (debounce) clearTimeout(debounce)
      stopListening()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [householdId, sync])

  return null
}

import { useEffect } from 'react'
import { useAuth } from '@/auth/useAuth'
import { todayISO } from '@/lib/dates'
import { isConnectedFor, readHealthLocal, syncHealth, writeHealthLocal } from '@/lib/healthSync'
import { SYNC_MIN_INTERVAL_MS } from '@/notifications/MealNeedsSync'
import { healthPlatform, type HealthPlatform } from '@/platform/health'

type HealthSyncProps = {
  platform?: HealthPlatform
  sync?: typeof syncHealth
}

// Sin interfaz: en el APK, si esta persona conectó Health Connect, trae peso, grasa y actividad al abrir la app y al
// volver a ella (como mucho cada 10 min). Los fallos no se muestran: se reintenta en el siguiente disparo.
export function HealthSync({ platform, sync = syncHealth }: HealthSyncProps) {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const userId = auth.status === 'signedIn' ? auth.session.user.id : undefined

  useEffect(() => {
    if (!householdId || !userId) return
    const device = platform ?? healthPlatform()
    let stopped = false
    let inFlight = false
    let lastSyncAt = 0

    async function run() {
      if (inFlight || stopped) return
      if (!isConnectedFor(readHealthLocal(), userId as string)) return
      inFlight = true
      try {
        if ((await device.availability()) !== 'available') return
        const { data } = await sync(device, householdId as string, todayISO())
        // Con la sesión cerrada o cambiada a mitad, no se escribe nada (sería el estado de otra persona).
        if (data && !stopped) {
          lastSyncAt = Date.now()
          // Solo se actualiza «última vez»: `connected` y `userId` no se tocan.
          writeHealthLocal({ ...readHealthLocal(), last: data })
        }
      } finally {
        inFlight = false
      }
    }

    function onVisible() {
      if (document.visibilityState === 'visible' && Date.now() - lastSyncAt >= SYNC_MIN_INTERVAL_MS) void run()
    }

    document.addEventListener('visibilitychange', onVisible)
    void run()
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [householdId, userId, platform, sync])

  return null
}

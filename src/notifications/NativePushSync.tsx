import { useEffect } from 'react'
import { useAuth } from '@/auth/useAuth'
import { refreshNativeToken } from '@/lib/notifications'
import { SYNC_MIN_INTERVAL_MS } from '@/notifications/MealNeedsSync'
import { isNativeApp } from '@/platform/native'

type NativePushSyncProps = {
  isNative?: () => boolean
  refresh?: typeof refreshNativeToken
}

// Sin interfaz: en el APK, si FCM rota el token de este móvil, sube el nuevo y borra el viejo. Al abrir la app y al
// volver a ella (como mucho cada 10 min). Los fallos no se muestran: se reintenta en el siguiente disparo.
export function NativePushSync({ isNative = isNativeApp, refresh = refreshNativeToken }: NativePushSyncProps) {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined

  useEffect(() => {
    if (!householdId || !isNative()) return
    let stopped = false
    let inFlight = false
    let lastRunAt = 0

    async function run() {
      if (inFlight || stopped) return
      inFlight = true
      try {
        await refresh(householdId as string)
        lastRunAt = Date.now()
      } finally {
        inFlight = false
      }
    }

    function onVisible() {
      if (document.visibilityState === 'visible' && Date.now() - lastRunAt >= SYNC_MIN_INTERVAL_MS) void run()
    }

    document.addEventListener('visibilitychange', onVisible)
    void run()
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [householdId, isNative, refresh])

  return null
}

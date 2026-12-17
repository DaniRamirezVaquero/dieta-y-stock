import { Capacitor } from '@capacitor/core'
import { isNativeApp } from '@/platform/native'

// Solo rutas de la propia app (misma regla que safePath de public/push-handler.js: si cambias una, cambia la otra).
// «//x», «/\x», «https://otro» y «javascript:» acaban en otro origen o esquema y dan «/».
export function safeAppPath(url: unknown, origin: string = window.location.origin): string {
  if (typeof url !== 'string') return '/'
  try {
    const parsed = new URL(url, origin)
    return parsed.origin === origin ? parsed.pathname + parsed.search + parsed.hash : '/'
  } catch {
    return '/'
  }
}

// En el APK: al tocar un aviso (con la app abierta, en segundo plano o cerrada: el plugin retiene el evento hasta que
// hay listener) navega a su ruta.
export function registerPushTap(navigate: (path: string) => void): void {
  if (!isNativeApp() || !Capacitor.isPluginAvailable('PushNotifications')) return
  void import('@capacitor/push-notifications')
    .then(({ PushNotifications }) =>
      PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
        const data = notification.data as Record<string, unknown> | undefined
        navigate(safeAppPath(data?.url))
      }),
    )
    .catch(() => {})
}

import { Capacitor, registerPlugin } from '@capacitor/core'
import { isNativeApp } from '@/platform/native'

// Plugin propio del APK (NativeNoticesPlugin.java, issue 73). Que exista es la señal de que este APK pinta los avisos él
// mismo (botones y aviso fijado); un APK anterior sigue recibiendo el aviso clásico.
type NativeNotices = { cancel(options: { tag: string }): Promise<void> }

export const hasNativeNotices = (): boolean => isNativeApp() && Capacitor.isPluginAvailable('NativeNotices')

// Retira un aviso de la bandeja (el fijado de descongelar, ya resuelto). Nunca lanza.
export async function cancelNotice(tag: string): Promise<void> {
  if (!hasNativeNotices()) return
  try {
    await registerPlugin<NativeNotices>('NativeNotices').cancel({ tag })
  } catch {
    // Caducará solo cuando pase la comida.
  }
}

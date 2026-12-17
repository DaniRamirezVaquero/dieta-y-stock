import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'

// true dentro del APK de Android (Capacitor); false en el navegador y en la PWA.
export const isNativeApp = (): boolean => Capacitor.isNativePlatform()

// Botón atrás de Android: vuelve en el historial; en la primera pantalla, minimiza (no cierra) la app.
export function registerBackButton(): void {
  if (!isNativeApp()) return
  void App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back()
    else void App.minimizeApp()
  })
}

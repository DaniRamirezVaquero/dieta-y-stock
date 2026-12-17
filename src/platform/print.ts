import { Capacitor, registerPlugin } from '@capacitor/core'
import { failure, success, type Result } from '@/lib/result'
import { isNativeApp } from '@/platform/native'

// Imprimir la página. La WebView del APK no implementa window.print(): lo hace el plugin propio `PagePrint`
// (android/app/.../PagePrintPlugin.java), que abre el diálogo de impresión de Android. Como el APK carga la web
// desplegada, puede haber uno instalado sin el plugin ('outdated') hasta que se reinstale.
export type PrintSupport = 'browser' | 'native' | 'outdated'

export const PRINT_FAILED = 'No se ha podido abrir la impresión. Inténtalo de nuevo.'
const PLUGIN = 'PagePrint'
const PagePrint = registerPlugin<{ print(options: { name: string }): Promise<void> }>(PLUGIN)

export function printSupport(): PrintSupport {
  if (!isNativeApp()) return 'browser'
  return Capacitor.isPluginAvailable(PLUGIN) ? 'native' : 'outdated'
}

// `name` es el nombre del trabajo en Android y el que propone para el PDF. Nunca lanza.
export async function printPage(name: string): Promise<Result<null>> {
  const support = printSupport()
  if (support === 'outdated') return failure(PRINT_FAILED)
  try {
    if (support === 'native') await PagePrint.print({ name })
    else window.print()
    return success(null)
  } catch {
    return failure(PRINT_FAILED)
  }
}

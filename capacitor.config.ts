import type { CapacitorConfig } from '@capacitor/cli'
import { loadEnv } from 'vite'

// El APK abre la web desplegada (fase 12a): cada despliegue llega sin reinstalar. Solo hay que rehacer el APK
// si cambia lo nativo (plugins, permisos, icono). CAP_SERVER_URL va en .env.local (ver .env.example).
const env = loadEnv('production', process.cwd(), '')
const serverUrl = env.CAP_SERVER_URL
if (!serverUrl) throw new Error('Falta CAP_SERVER_URL en .env.local (URL de Vercel, sin barra final).')

const config: CapacitorConfig = {
  appId: 'es.dietaystock.app',
  appName: 'Dieta y Stock',
  webDir: 'dist',
  server: { url: serverUrl, androidScheme: 'https' },
  // Con la app abierta, el aviso también sale en la bandeja (fase 12b).
  plugins: { PushNotifications: { presentationOptions: ['alert', 'sound'] } },
}
export default config

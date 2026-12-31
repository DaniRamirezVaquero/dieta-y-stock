import { Capacitor } from '@capacitor/core'
import { failure, success, type Result } from '@/lib/result'
import { isNativeApp } from '@/platform/native'
import { hasNativeNotices } from '@/platform/nativeNotices'

// Avisos push del dispositivo. En el navegador y la PWA, Web Push (service worker, `webPush`); en el APK de Android,
// Firebase Cloud Messaging por el plugin de Capacitor (`nativePush`). `pushPlatform()` elige la que toca.
export type PushState = 'unsupported' | 'denied' | 'prompt' | 'subscribed'
// Lo que se guarda en el servidor: Web Push (endpoint + claves) o token de FCM (en `endpoint`).
export type PushRegistration =
  | { channel: 'web'; endpoint: string; p256dh: string; auth: string }
  | { channel: 'fcm'; endpoint: string; native_ui?: boolean }
export type PushPlatform = {
  // Nunca lanza: ante cualquier fallo del navegador, «unsupported».
  state(): Promise<PushState>
  // Endpoint de la suscripción de este navegador (null si no hay o no se puede leer).
  endpoint(): Promise<string | null>
  subscribe(): Promise<Result<PushRegistration>>
  // Devuelve el endpoint que se quitó (null si no había suscripción).
  unsubscribe(): Promise<Result<string | null>>
}

export const PUSH_DENIED = 'Has bloqueado los avisos. Actívalos en los ajustes de Chrome para esta app y vuelve aquí.'
export const PUSH_DENIED_NATIVE =
  'Has bloqueado los avisos. Actívalos en Ajustes › Apps › Táper › Notificaciones y vuelve aquí.'
// = ANDROID_CHANNEL_ID en supabase/functions/_shared/fcm.ts y default_notification_channel_id en strings.xml.
export const PUSH_CHANNEL_ID = 'avisos'
export const TOKEN_TIMEOUT_MS = 10_000
export const FCM_TOKEN_KEY = 'push.fcmToken'
// Si al guardar el token este APK ya pintaba los avisos él mismo (al actualizar el APK hay que volver a decirlo).
export const FCM_NATIVE_UI_KEY = 'push.fcmNativeUi'
export const PUSH_FAILED = 'No hemos podido activar los avisos. Inténtalo de nuevo.'
export const PUSH_UNSUBSCRIBE_FAILED = 'No hemos podido desactivar los avisos. Inténtalo de nuevo.'

let configWarned = false

// Clave pública VAPID (base64url) → bytes para PushManager.subscribe.
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=')
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function publicKey(): string | null {
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY
  if (key) return key
  if (!configWarned) {
    configWarned = true
    console.error('Falta VITE_VAPID_PUBLIC_KEY: los avisos no están disponibles.')
  }
  return null
}

const hasWebPush = (): boolean =>
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  typeof window !== 'undefined' &&
  'PushManager' in window &&
  'Notification' in window

// Sin service worker registrado (npm run dev) no hay push: `ready` no resolvería nunca.
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!hasWebPush() || publicKey() === null) return null
  return (await navigator.serviceWorker.getRegistration()) ?? null
}

export const webPush: PushPlatform = {
  async state() {
    try {
      const reg = await registration()
      if (!reg) return 'unsupported'
      if (Notification.permission === 'denied') return 'denied'
      const subscription = await reg.pushManager.getSubscription()
      return subscription ? 'subscribed' : 'prompt'
    } catch {
      return 'unsupported'
    }
  },

  async endpoint() {
    try {
      const reg = await registration()
      return (await reg?.pushManager.getSubscription())?.endpoint ?? null
    } catch {
      return null
    }
  },

  async subscribe() {
    const reg = await registration()
    const key = publicKey()
    if (!reg || key === null) return failure(PUSH_FAILED)
    try {
      // El permiso se pide solo aquí, al pulsar «Activar avisos».
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') return failure(PUSH_DENIED)
      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToBytes(key),
      })
      const json = subscription.toJSON()
      const { p256dh, auth } = json.keys ?? {}
      if (!json.endpoint || !p256dh || !auth) return failure(PUSH_FAILED)
      return success({ channel: 'web', endpoint: json.endpoint, p256dh, auth })
    } catch {
      return failure(PUSH_FAILED)
    }
  },

  async unsubscribe() {
    const reg = await registration()
    if (!reg) return success(null)
    try {
      const subscription = await reg.pushManager.getSubscription()
      if (!subscription) return success(null)
      const { endpoint } = subscription
      await subscription.unsubscribe()
      return success(endpoint)
    } catch {
      return failure(PUSH_UNSUBSCRIBE_FAILED)
    }
  },
}

// ---------------------------------------------------------------------------------------------------------------
// APK de Android: FCM por @capacitor/push-notifications (import dinámico: solo se carga en el APK).

// El proxy de un plugin de Capacitor responde a CUALQUIER propiedad, también a `then`: si se devuelve suelto de una
// promesa, `await` llama a `plugin.then()` como método nativo y no termina nunca. Por eso va envuelto en un objeto.
const loadPlugin = async () => ({ plugin: (await import('@capacitor/push-notifications')).PushNotifications })
type Plugin = Awaited<ReturnType<typeof loadPlugin>>['plugin']

// El APK de la fase 12a no lleva el plugin: ahí los avisos no están disponibles hasta rehacer el APK.
const available = (): boolean => isNativeApp() && Capacitor.isPluginAvailable('PushNotifications')

export function readStoredToken(): string | null {
  try {
    return localStorage.getItem(FCM_TOKEN_KEY)
  } catch {
    return null
  }
}

export function storeToken(token: string | null): void {
  try {
    if (token === null) localStorage.removeItem(FCM_TOKEN_KEY)
    else localStorage.setItem(FCM_TOKEN_KEY, token)
  } catch {
    // Sin almacenamiento local la pantalla verá «prompt»: se vuelve a activar.
  }
}

export function readStoredNativeUi(): boolean {
  try {
    return localStorage.getItem(FCM_NATIVE_UI_KEY) === '1'
  } catch {
    return false
  }
}

export function storeNativeUi(value: boolean): void {
  try {
    if (value) localStorage.setItem(FCM_NATIVE_UI_KEY, '1')
    else localStorage.removeItem(FCM_NATIVE_UI_KEY)
  } catch {
    // Se volverá a subir al abrir la app.
  }
}

// Un canal por tipo de aviso, cada uno con su nombre e importancia (el usuario los ajusta en Ajustes de Android).
// Los ids = ANDROID_CHANNEL_IDS en supabase/functions/_shared/fcm.ts. `avisos` es el por defecto (strings.xml) y el de
// los avisos sin canal propio.
export const CHANNELS = [
  { id: PUSH_CHANNEL_ID, name: 'Avisos', description: 'Comidas apuntadas solas y otros avisos', importance: 4 },
  { id: 'descongelar', name: 'Descongelar', description: 'Qué sacar del congelador esta noche', importance: 4 },
  // Sin sonido: por aquí se pone al día el aviso fijado cuando ya se ha sacado una parte (issue 360).
  { id: 'descongelar_cambios', name: 'Descongelar (cambios)', description: 'Pone al día el aviso sin sonar', importance: 2 },
  { id: 'cocina', name: 'Antes de cocinar', description: 'Envases abiertos y platos preparados', importance: 3 },
  { id: 'compra', name: 'Compra', description: 'Lo que falta para hoy o mañana', importance: 4 },
  { id: 'batido', name: 'Batido', description: 'Recordatorio del batido', importance: 3 },
] as const

// Idempotente: los canales tienen que existir antes de que llegue el primer aviso de cada tipo (se crean al arrancar).
export async function ensureChannel(plugin: Plugin): Promise<void> {
  await Promise.all(
    CHANNELS.map((channel) => plugin.createChannel({ ...channel, visibility: 1, vibration: channel.importance > 2 })),
  )
}

// register() emite `registration` de forma asíncrona: los listeners se añaden antes. null si falla o tarda demasiado.
export async function fetchToken(plugin: Plugin): Promise<string | null> {
  const handles: { remove: () => Promise<void> }[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  let done = false
  const release = (handle: { remove: () => Promise<void> }) => handle.remove().catch(() => {})
  // Un handle que llega después de resolver (p. ej. tras el timeout) se quita enseguida, no se acumula.
  const track = (handle: { remove: () => Promise<void> }) => {
    if (done) void release(handle)
    else handles.push(handle)
  }
  try {
    return await new Promise<string | null>((resolve) => {
      timer = setTimeout(() => resolve(null), TOKEN_TIMEOUT_MS)
      void (async () => {
        try {
          track(await plugin.addListener('registration', ({ value }) => resolve(value || null)))
          track(await plugin.addListener('registrationError', () => resolve(null)))
          await plugin.register()
        } catch {
          resolve(null)
        }
      })()
    })
  } finally {
    done = true
    clearTimeout(timer)
    await Promise.all(handles.map(release))
  }
}

export async function nativePermission(plugin: Plugin): Promise<'granted' | 'denied' | 'prompt'> {
  const { receive } = await plugin.checkPermissions()
  if (receive === 'granted' || receive === 'denied') return receive
  return 'prompt'
}

// Para NativePushSync: el token que FCM da ahora a este móvil, o null si no hay permiso o falla. Nunca lanza.
export async function fetchFreshToken(): Promise<string | null> {
  if (!available()) return null
  try {
    const { plugin } = await loadPlugin()
    if ((await nativePermission(plugin)) !== 'granted') return null
    await ensureChannel(plugin)
    return await fetchToken(plugin)
  } catch {
    return null
  }
}

export const nativePush: PushPlatform = {
  async state() {
    if (!available()) return 'unsupported'
    try {
      const permission = await nativePermission((await loadPlugin()).plugin)
      if (permission === 'denied') return 'denied'
      return permission === 'granted' && readStoredToken() !== null ? 'subscribed' : 'prompt'
    } catch {
      // El plugin está (available() ya lo comprobó): un fallo puntual no es «actualiza la app»; se puede reintentar.
      return 'prompt'
    }
  },

  async endpoint() {
    return readStoredToken()
  },

  async subscribe() {
    if (!available()) return failure(PUSH_FAILED)
    try {
      const { plugin } = await loadPlugin()
      // El permiso (Android 13+) se pide solo aquí, al pulsar «Activar avisos».
      const { receive } = await plugin.requestPermissions()
      if (receive !== 'granted') return failure(PUSH_DENIED_NATIVE)
      await ensureChannel(plugin)
      const token = await fetchToken(plugin)
      if (token === null) return failure(PUSH_FAILED)
      storeToken(token)
      const nativeUi = hasNativeNotices()
      storeNativeUi(nativeUi)
      return success({ channel: 'fcm', endpoint: token, ...(nativeUi ? { native_ui: true } : {}) })
    } catch {
      return failure(PUSH_FAILED)
    }
  },

  async unsubscribe() {
    const token = readStoredToken()
    if (!available()) return success(token)
    try {
      const { plugin } = await loadPlugin()
      await plugin.unregister()
      storeToken(null)
      storeNativeUi(false)
      await plugin.removeAllDeliveredNotifications().catch(() => {})
      return success(token)
    } catch {
      return failure(PUSH_UNSUBSCRIBE_FAILED)
    }
  },
}

export const pushPlatform = (): PushPlatform => (isNativeApp() ? nativePush : webPush)

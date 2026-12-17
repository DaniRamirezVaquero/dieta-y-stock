import { LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { failure, success, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import {
  fetchFreshToken,
  pushPlatform,
  readStoredToken,
  storeToken,
  type PushPlatform,
  type PushRegistration,
} from '@/platform/push'

export type NotificationSettings = {
  thawEnabled: boolean
  // HH:MM, hora local de la persona.
  thawTime: string
  cookingEnabled: boolean
  cookingLeadMin: number
  // Aviso de la víspera con lo que no hay o no llega para las comidas de mañana. Si sigue faltando para el almuerzo o
  // la cena, se recuerda ese día a missingMorningTime y 1 h antes. missingEnabled apaga los tres.
  missingEnabled: boolean
  missingTime: string
  missingMorningTime: string
  // Cuando una comida suya se apunta sola.
  autoConfirmEnabled: boolean
  // A la hora de la comida del batido y 1 h después si sigue sin marcar.
  shakeEnabled: boolean
}

// Mismos valores que los defectos de la tabla notification_settings: sin fila, todo activo.
export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  thawEnabled: true,
  thawTime: '21:00',
  cookingEnabled: true,
  cookingLeadMin: 30,
  missingEnabled: true,
  missingTime: '19:00',
  missingMorningTime: '10:00',
  autoConfirmEnabled: true,
  shakeEnabled: true,
}

export const COOKING_LEAD_MIN = { min: 0, max: 180 }
export const INVALID_TIME = 'Escribe una hora válida (por ejemplo, 21:00).'
export const INVALID_LEAD = `Los minutos tienen que ser un número entero entre ${COOKING_LEAD_MIN.min} y ${COOKING_LEAD_MIN.max}.`

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

// Postgres devuelve time como HH:MM:SS.
export const shortTime = (time: string): string => time.slice(0, 5)

export function validateNotificationSettings(settings: NotificationSettings): Result<NotificationSettings> {
  if (!TIME_PATTERN.test(settings.missingTime)) return failure(INVALID_TIME, 'missingTime')
  if (!TIME_PATTERN.test(settings.missingMorningTime)) return failure(INVALID_TIME, 'missingMorningTime')
  if (!TIME_PATTERN.test(settings.thawTime)) return failure(INVALID_TIME, 'thawTime')
  const lead = settings.cookingLeadMin
  if (!Number.isInteger(lead) || lead < COOKING_LEAD_MIN.min || lead > COOKING_LEAD_MIN.max) {
    return failure(INVALID_LEAD, 'cookingLeadMin')
  }
  return success(settings)
}

export async function fetchNotificationSettings(
  householdId: string,
  userId: string,
): Promise<Result<NotificationSettings>> {
  const { data, error } = await supabase
    .from('notification_settings')
    .select(
      'thaw_enabled, thaw_time, cooking_enabled, cooking_lead_min, missing_enabled, missing_time, missing_morning_time, auto_confirm_enabled, shake_enabled',
    )
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) return failure(LOAD_FAILED)
  if (!data) return success(DEFAULT_NOTIFICATION_SETTINGS)
  return success({
    thawEnabled: data.thaw_enabled,
    thawTime: shortTime(data.thaw_time),
    cookingEnabled: data.cooking_enabled,
    cookingLeadMin: data.cooking_lead_min,
    missingEnabled: data.missing_enabled,
    missingTime: shortTime(data.missing_time),
    missingMorningTime: shortTime(data.missing_morning_time),
    autoConfirmEnabled: data.auto_confirm_enabled,
    shakeEnabled: data.shake_enabled,
  })
}

export async function saveNotificationSettings(
  householdId: string,
  settings: NotificationSettings,
): Promise<Result<NotificationSettings>> {
  const valid = validateNotificationSettings(settings)
  if (valid.error) return valid
  // La RPC guarda las de quien está conectado (la RLS solo deja las propias).
  const { error } = await supabase.rpc('save_notification_settings', {
    hid: householdId,
    settings: {
      thaw_enabled: settings.thawEnabled,
      thaw_time: settings.thawTime,
      cooking_enabled: settings.cookingEnabled,
      cooking_lead_min: settings.cookingLeadMin,
      missing_enabled: settings.missingEnabled,
      missing_time: settings.missingTime,
      missing_morning_time: settings.missingMorningTime,
      auto_confirm_enabled: settings.autoConfirmEnabled,
      shake_enabled: settings.shakeEnabled,
    },
  })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : success(settings)
}

export async function savePushSubscription(householdId: string, registration: PushRegistration): Promise<Result<null>> {
  const { error } = await supabase.rpc('save_push_subscription', { hid: householdId, sub: registration })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : success(null)
}

export async function deletePushSubscription(endpoint: string): Promise<Result<null>> {
  const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : success(null)
}

// ¿Está este endpoint guardado para la persona conectada? La RLS solo deja leer las suscripciones propias, así que un
// endpoint de otra cuenta (el móvil lo usó otra persona) cuenta como no registrado.
export async function isEndpointRegistered(endpoint: string): Promise<Result<boolean>> {
  const { data, error } = await supabase.from('push_subscriptions').select('id').eq('endpoint', endpoint).maybeSingle()
  return error ? failure(LOAD_FAILED) : success(data !== null)
}

// ¿Tiene esta persona la app de Android con avisos? Entonces el servidor solo le envía por FCM («el APK manda»).
// La RLS limita la consulta a sus propias filas; además se filtra por casa.
export async function hasNativeDevice(householdId: string): Promise<Result<boolean>> {
  const { data, error } = await supabase
    .from('push_subscriptions')
    .select('id')
    .eq('household_id', householdId)
    .eq('channel', 'fcm')
    .limit(1)
  return error ? failure(LOAD_FAILED) : success((data ?? []).length > 0)
}

export type NativeTokenDeps = {
  stored: () => string | null
  fresh: () => Promise<string | null>
  store: (token: string | null) => void
  isRegistered: typeof isEndpointRegistered
  save: typeof savePushSubscription
  remove: typeof deletePushSubscription
}
const defaultNativeDeps: NativeTokenDeps = {
  stored: readStoredToken,
  fresh: fetchFreshToken,
  store: storeToken,
  isRegistered: isEndpointRegistered,
  save: savePushSubscription,
  remove: deletePushSubscription,
}

// Si FCM rota el token (al restaurar el móvil o cuando Google lo renueva; reinstalar no, borra el almacenamiento),
// sube el nuevo y borra el viejo. Solo si el token guardado es de ESTA persona. Nunca lanza.
export async function refreshNativeToken(householdId: string, deps: NativeTokenDeps = defaultNativeDeps): Promise<void> {
  try {
    const stored = deps.stored()
    if (!stored) return
    const registered = await deps.isRegistered(stored)
    if (registered.error || !registered.data) return
    const fresh = await deps.fresh()
    if (!fresh || fresh === stored) return
    const saved = await deps.save(householdId, { channel: 'fcm', endpoint: fresh })
    if (saved.error) return
    await deps.remove(stored)
    deps.store(fresh)
  } catch {
    // Se reintenta en el siguiente disparo.
  }
}

// Al cerrar sesión: este móvil deja de recibir los avisos de quien sale (borra su fila mientras la sesión sigue
// válida y da de baja la suscripción del navegador). Nunca lanza: si algo falla, la sesión se cierra igualmente.
export async function releaseThisDevice(platform: PushPlatform = pushPlatform()): Promise<void> {
  try {
    const endpoint = await platform.endpoint()
    if (!endpoint) return
    await deletePushSubscription(endpoint)
    await platform.unsubscribe()
  } catch {
    // Sin más: cerrar sesión no debe depender de esto.
  }
}

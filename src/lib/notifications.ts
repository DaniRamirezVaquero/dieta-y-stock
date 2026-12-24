import { LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { failure, success, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import {
  fetchFreshToken,
  pushPlatform,
  readStoredNativeUi,
  readStoredToken,
  storeNativeUi,
  storeToken,
  type PushPlatform,
  type PushRegistration,
} from '@/platform/push'
import { hasNativeNotices } from '@/platform/nativeNotices'

export type NotificationSettings = {
  thawEnabled: boolean
  // HH:MM, hora local de la persona.
  thawTime: string
  // «Saca X de la nevera» una hora antes de la comida para la que se descongeló.
  thawOutEnabled: boolean
  progressReviewEnabled: boolean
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
  // Fase 43 D: recordatorio de pesarse, solo si aún no hay pesaje ese día. DESACTIVADO por defecto (hay que activarlo).
  weighEnabled: boolean
  weighWeekdayTime: string
  weighWeekendTime: string
}

// Mismos valores que los defectos de la tabla notification_settings: sin fila, todo activo.
export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  thawEnabled: true,
  thawTime: '21:00',
  thawOutEnabled: true,
  progressReviewEnabled: true,
  cookingEnabled: true,
  cookingLeadMin: 30,
  missingEnabled: true,
  missingTime: '19:00',
  missingMorningTime: '10:00',
  autoConfirmEnabled: true,
  shakeEnabled: true,
  // Mismos valores que weigh_* de la tabla: apagado, 7:00 los laborables y 8:30 los fines de semana.
  weighEnabled: false,
  weighWeekdayTime: '07:00',
  weighWeekendTime: '08:30',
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
  if (!TIME_PATTERN.test(settings.weighWeekdayTime)) return failure(INVALID_TIME, 'weighWeekdayTime')
  if (!TIME_PATTERN.test(settings.weighWeekendTime)) return failure(INVALID_TIME, 'weighWeekendTime')
  const lead = settings.cookingLeadMin
  if (!Number.isInteger(lead) || lead < COOKING_LEAD_MIN.min || lead > COOKING_LEAD_MIN.max) {
    return failure(INVALID_LEAD, 'cookingLeadMin')
  }
  return success(settings)
}

type NotificationSettingsRow = {
  thaw_enabled: boolean
  thaw_time: string
  cooking_enabled: boolean
  cooking_lead_min: number
  missing_enabled: boolean
  missing_time: string
  missing_morning_time: string
  auto_confirm_enabled: boolean
  shake_enabled: boolean
  weigh_enabled?: boolean
  weigh_weekday_time?: string
  weigh_weekend_time?: string
  thaw_out_enabled?: boolean
  progress_review_enabled?: boolean
}

export async function fetchNotificationSettings(
  householdId: string,
  userId: string,
): Promise<Result<NotificationSettings>> {
  const base =
    'thaw_enabled, thaw_time, cooking_enabled, cooking_lead_min, missing_enabled, missing_time, missing_morning_time, auto_confirm_enabled, shake_enabled'
  const read = (columns: string) =>
    supabase.from('notification_settings').select(columns).eq('household_id', householdId).eq('user_id', userId).maybeSingle()
  let result = await read(`${base}, weigh_enabled, weigh_weekday_time, weigh_weekend_time, thaw_out_enabled, progress_review_enabled`)
  // Sin la migración de la fase 43 D (el cliente puede llegar antes): se leen las de siempre y el recordatorio sale apagado.
  if (result.error) result = await read(base)
  const { data, error } = result as { data: NotificationSettingsRow | null; error: unknown }
  if (error) return failure(LOAD_FAILED)
  if (!data) return success(DEFAULT_NOTIFICATION_SETTINGS)
  return success({
    thawEnabled: data.thaw_enabled,
    thawTime: shortTime(data.thaw_time),
    thawOutEnabled: data.thaw_out_enabled ?? DEFAULT_NOTIFICATION_SETTINGS.thawOutEnabled,
    progressReviewEnabled: data.progress_review_enabled ?? DEFAULT_NOTIFICATION_SETTINGS.progressReviewEnabled,
    cookingEnabled: data.cooking_enabled,
    cookingLeadMin: data.cooking_lead_min,
    missingEnabled: data.missing_enabled,
    missingTime: shortTime(data.missing_time),
    missingMorningTime: shortTime(data.missing_morning_time),
    autoConfirmEnabled: data.auto_confirm_enabled,
    shakeEnabled: data.shake_enabled,
    weighEnabled: data.weigh_enabled ?? DEFAULT_NOTIFICATION_SETTINGS.weighEnabled,
    weighWeekdayTime: data.weigh_weekday_time ? shortTime(data.weigh_weekday_time) : DEFAULT_NOTIFICATION_SETTINGS.weighWeekdayTime,
    weighWeekendTime: data.weigh_weekend_time ? shortTime(data.weigh_weekend_time) : DEFAULT_NOTIFICATION_SETTINGS.weighWeekendTime,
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
      thaw_out_enabled: settings.thawOutEnabled,
      progress_review_enabled: settings.progressReviewEnabled,
      cooking_enabled: settings.cookingEnabled,
      cooking_lead_min: settings.cookingLeadMin,
      missing_enabled: settings.missingEnabled,
      missing_time: settings.missingTime,
      missing_morning_time: settings.missingMorningTime,
      auto_confirm_enabled: settings.autoConfirmEnabled,
      shake_enabled: settings.shakeEnabled,
      weigh_enabled: settings.weighEnabled,
      weigh_weekday_time: settings.weighWeekdayTime,
      weigh_weekend_time: settings.weighWeekendTime,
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
  nativeUi?: () => { now: boolean; saved: boolean; store: (value: boolean) => void }
}
const defaultNativeDeps: NativeTokenDeps = {
  stored: readStoredToken,
  fresh: fetchFreshToken,
  store: storeToken,
  isRegistered: isEndpointRegistered,
  save: savePushSubscription,
  remove: deletePushSubscription,
  nativeUi: () => ({ now: hasNativeNotices(), saved: readStoredNativeUi(), store: storeNativeUi }),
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
    // También se sube si el APK ha pasado a pintar los avisos él mismo (o ha dejado de hacerlo).
    const ui = deps.nativeUi?.() ?? { now: false, saved: false, store: () => {} }
    if (!fresh || (fresh === stored && ui.now === ui.saved)) return
    const saved = await deps.save(householdId, { channel: 'fcm', endpoint: fresh, ...(ui.now ? { native_ui: true } : {}) })
    if (saved.error) return
    ui.store(ui.now)
    if (fresh === stored) return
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

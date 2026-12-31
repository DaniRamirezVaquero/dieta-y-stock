// Lógica pura del envío por Firebase Cloud Messaging (HTTP v1) sin SDK: JWT RS256 con WebCrypto, access token OAuth2 de
// la cuenta de servicio y clasificación de respuestas. Sin Deno, jsr: ni npm: (se prueba con Vitest); fetch, subtle y el
// reloj se inyectan. Nunca se escribe en un log el token, la clave ni el JWT.
import type { PushPayload, SendOutcome } from './notifications.ts'

export type ServiceAccount = { project_id: string; client_email: string; private_key: string; private_key_id?: string }

export const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'
export const TOKEN_URL = 'https://oauth2.googleapis.com/token'
// = PUSH_CHANNEL_ID en src/platform/push.ts y default_notification_channel_id en strings.xml: si cambias uno, cambia el resto.
export const ANDROID_CHANNEL_ID = 'avisos'
// Un canal por tipo de aviso; tienen que existir en el móvil (src/platform/push.ts, CHANNELS) antes del primer aviso:
// si no existe, Android usa el canal por defecto del manifiesto (`avisos`).
export const ANDROID_CHANNEL_IDS: readonly string[] = ['avisos', 'descongelar', 'descongelar_cambios', 'cocina', 'compra', 'batido']
export const TOKEN_LIFETIME_S = 3600
export const TOKEN_REFRESH_MARGIN_S = 300
// iat algo en el pasado: tolera relojes adelantados (si no, Google responde invalid_grant).
export const JWT_CLOCK_SKEW_S = 30
export const OAUTH_FAILURE_TTL_S = 60

const GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:jwt-bearer'
const PEM_PKCS8 = /-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----/

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

// JSON de la cuenta de servicio (una línea). null si no es válido o le faltan campos.
export function parseServiceAccount(raw: string): ServiceAccount | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return null
    const { project_id, client_email, private_key, private_key_id } = parsed
    if (typeof project_id !== 'string' || project_id === '') return null
    if (typeof client_email !== 'string' || client_email === '') return null
    if (typeof private_key !== 'string' || !PEM_PKCS8.test(private_key)) return null
    return {
      project_id,
      client_email,
      private_key,
      ...(typeof private_key_id === 'string' ? { private_key_id } : {}),
    }
  } catch {
    return null
  }
}

export function pemToPkcs8(pem: string): ArrayBuffer {
  const base64 = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '')
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function signJwt(
  account: ServiceAccount,
  nowS: number,
  subtle: SubtleCrypto = crypto.subtle,
): Promise<string> {
  const iat = Math.floor(nowS) - JWT_CLOCK_SKEW_S
  const header = { alg: 'RS256', typ: 'JWT', ...(account.private_key_id ? { kid: account.private_key_id } : {}) }
  const claims = { iss: account.client_email, scope: FCM_SCOPE, aud: TOKEN_URL, iat, exp: iat + TOKEN_LIFETIME_S }
  const unsigned = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(claims))}`
  const key = await subtle.importKey(
    'pkcs8',
    pemToPkcs8(account.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned))
  return `${unsigned}.${base64UrlEncode(new Uint8Array(signature))}`
}

export type TokenSource = { get(): Promise<string | null>; invalidate(): void }

// Access token OAuth2 en caché (en memoria). Renueva si faltan menos de TOKEN_REFRESH_MARGIN_S y comparte la petición
// en vuelo. Si Google no responde bien devuelve null (y el siguiente get() vuelve a intentarlo).
export function createTokenSource(
  account: ServiceAccount,
  fetchFn: typeof fetch,
  now: () => number = () => Date.now() / 1000,
  subtle: SubtleCrypto = crypto.subtle,
): TokenSource {
  let cached: { value: string; expiresAtS: number } | null = null
  let failedUntilS = 0
  let inFlight: Promise<string | null> | null = null

  async function request(): Promise<string | null> {
    try {
      const assertion = await signJwt(account, now(), subtle)
      const response = await fetchFn(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: GRANT_TYPE, assertion }).toString(),
      })
      if (response.status !== 200) return null
      const body: unknown = await response.json().catch(() => null)
      if (!isRecord(body) || typeof body.access_token !== 'string' || body.access_token === '') return null
      const lifetime = typeof body.expires_in === 'number' ? body.expires_in : TOKEN_LIFETIME_S
      cached = { value: body.access_token, expiresAtS: now() + lifetime }
      return cached.value
    } catch {
      return null
    }
  }

  // Un fallo de OAuth se recuerda OAUTH_FAILURE_TTL_S: no se reintenta en cada envío de la misma ejecución.
  async function refresh(): Promise<string | null> {
    const token = await request()
    if (token === null) failedUntilS = now() + OAUTH_FAILURE_TTL_S
    return token
  }

  return {
    async get() {
      if (cached && cached.expiresAtS - now() > TOKEN_REFRESH_MARGIN_S) return cached.value
      if (now() < failedUntilS) return null
      inFlight ??= refresh().finally(() => {
        inFlight = null
      })
      return inFlight
    },
    invalidate() {
      cached = null
      failedUntilS = 0
    },
  }
}

// data solo admite strings (un número da 400 INVALID_ARGUMENT).
export function buildFcmMessage(token: string, payload: PushPayload, ttlS: number, collapseKey: string) {
  return {
    message: {
      token,
      notification: { title: payload.title, body: payload.body },
      data: { url: payload.url, tag: payload.tag },
      android: {
        priority: 'high',
        ttl: `${ttlS}s`,
        collapse_key: collapseKey,
        notification: {
          channel_id: ANDROID_CHANNEL_IDS.includes(payload.channel) ? payload.channel : ANDROID_CHANNEL_ID,
          tag: payload.tag,
          color: payload.color,
        },
      },
    },
  }
}

// Botón del aviso nativo: abrir una ruta, retirarlo o registrar algo en el servidor sin abrir la app.
export type NativeAction =
  | { id: 'open'; title: string; url: string }
  | { id: 'dismiss'; title: string }
  | { id: 'post'; title: string; url: string; token: string }

export type NativeExtras = { actions?: NativeAction[]; ongoing?: boolean; expiresAt?: number; clear?: boolean }

// Mensaje solo de datos para el APK con servicio propio (TaperMessagingService): él pinta el aviso. Todo strings.
export function buildNativeMessage(token: string, payload: PushPayload, ttlS: number, extras: NativeExtras = {}) {
  return {
    message: {
      token,
      data: {
        v: '2',
        kind: payload.kind,
        title: payload.title,
        body: payload.body,
        url: payload.url,
        tag: payload.tag,
        channel: ANDROID_CHANNEL_IDS.includes(payload.channel) ? payload.channel : ANDROID_CHANNEL_ID,
        color: payload.color,
        ...(extras.actions?.length ? { actions: JSON.stringify(extras.actions) } : {}),
        ...(extras.ongoing ? { ongoing: '1' } : {}),
        ...(extras.expiresAt ? { expiresAt: String(extras.expiresAt) } : {}),
        ...(extras.clear ? { clear: '1' } : {}),
      },
      android: { priority: 'high', ttl: `${ttlS}s`, collapse_key: payload.tag },
    },
  }
}

function errorCodeOf(body: unknown): string {
  const error = isRecord(body) ? body.error : null
  if (!isRecord(error)) return 'UNKNOWN'
  if (Array.isArray(error.details)) {
    for (const detail of error.details) {
      if (isRecord(detail) && typeof detail.errorCode === 'string') return detail.errorCode
    }
  }
  return typeof error.status === 'string' ? error.status : 'UNKNOWN'
}

// ¿Señala el 400 al token (y no al resto del mensaje)? FCM lo dice en details[].fieldViolations[].field.
function violatesTokenField(body: unknown): boolean {
  const error = isRecord(body) ? body.error : null
  if (!isRecord(error) || !Array.isArray(error.details)) return false
  return error.details.some(
    (detail) =>
      isRecord(detail) &&
      Array.isArray(detail.fieldViolations) &&
      detail.fieldViolations.some(
        (violation) => isRecord(violation) && typeof violation.field === 'string' && violation.field === 'message.token',
      ),
  )
}

export type FcmOutcome = SendOutcome & { code: string; config: boolean }

export type FcmLog = (entry: Record<string, unknown>) => void

// Un envío por FCM. Nunca lanza. Un 401 invalida el access token en caché; un 404 sin código de token es un fallo de
// configuración (se registra con step 'config' y no se borra nada). Nunca se registra el token ni el cuerpo.
export async function sendFcmMessage(
  account: ServiceAccount,
  tokens: TokenSource,
  fetchFn: typeof fetch,
  token: string,
  payload: PushPayload,
  ttlS: number,
  log: FcmLog,
  // Solo para móviles con servicio nativo propio.
  native?: NativeExtras,
): Promise<SendOutcome> {
  try {
    const accessToken = await tokens.get()
    if (!accessToken) {
      log({ step: 'oauth' })
      return { ok: false, gone: false }
    }
    const res = await fetchFn(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(
        native ? buildNativeMessage(token, payload, ttlS, native) : buildFcmMessage(token, payload, ttlS, payload.tag),
      ),
    })
    const outcome = fcmOutcome(res.status, await res.json().catch(() => null))
    if (res.status === 401) tokens.invalidate()
    if (outcome.config) log({ step: 'config', reason: 'fcm' })
    else if (!outcome.ok && !outcome.gone) log({ step: 'push', channel: 'fcm', status: res.status, code: outcome.code })
    return { ok: outcome.ok, gone: outcome.gone }
  } catch {
    log({ step: 'push', channel: 'fcm', status: 0 })
    return { ok: false, gone: false }
  }
}

// 200 = enviado. `gone` (el token ya no vale y se borra) solo si FCM lo dice: UNREGISTERED, SENDER_ID_MISMATCH o un
// INVALID_ARGUMENT que señala el campo message.token. Un 404 sin ese código (p. ej. NOT_FOUND por un project_id
// erróneo) es un fallo de configuración: `config` = true y no se borra nada. El resto falla sin borrar.
export function fcmOutcome(status: number, body: unknown): FcmOutcome {
  if (status === 200) return { ok: true, gone: false, code: 'ok', config: false }
  const code = errorCodeOf(body)
  const gone =
    code === 'UNREGISTERED' ||
    code === 'SENDER_ID_MISMATCH' ||
    (code === 'INVALID_ARGUMENT' && violatesTokenField(body))
  return { ok: false, gone, code, config: status === 404 && !gone }
}

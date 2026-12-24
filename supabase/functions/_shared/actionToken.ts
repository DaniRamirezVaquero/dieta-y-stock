// Firma de los botones de un aviso nativo (issue 73): el móvil no tiene la sesión de la app, así que cada botón que
// escribe lleva un token que solo sirve para esa persona, casa y día, y caduca. La clave sale del secreto del cron
// (con prefijo propio, para que un token no valga como otra cosa). Lógica pura con WebCrypto.
export type ActionClaims = { h: string; u: string; d: string; e: number }

const PREFIX = 'notification-action:'
const encoder = new TextEncoder()

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes
  } catch {
    return null
  }
}

const hmacKey = (secret: string) =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])

export async function signAction(secret: string, claims: ActionClaims): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(claims)))
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(PREFIX + body))
  return `${body}.${toBase64Url(new Uint8Array(signature))}`
}

// null si la firma no cuadra, está mal formado o ha caducado. Un secreto vacío nunca vale.
export async function verifyAction(secret: string, token: unknown, nowS: number): Promise<ActionClaims | null> {
  if (secret === '' || typeof token !== 'string' || token.length > 600) return null
  const [body, signature, ...rest] = token.split('.')
  const bytes = signature ? fromBase64Url(signature) : null
  if (!body || !bytes || rest.length > 0) return null
  const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), bytes, encoder.encode(PREFIX + body))
  const raw = valid ? fromBase64Url(body) : null
  if (!raw) return null
  try {
    const claims = JSON.parse(new TextDecoder().decode(raw)) as Partial<ActionClaims>
    const { h, u, d, e } = claims
    if (typeof h !== 'string' || typeof u !== 'string' || typeof d !== 'string' || typeof e !== 'number') return null
    return e > nowS ? { h, u, d, e } : null
  } catch {
    return null
  }
}

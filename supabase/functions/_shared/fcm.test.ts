import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  ANDROID_CHANNEL_ID,
  base64UrlEncode,
  buildFcmMessage,
  createTokenSource,
  FCM_SCOPE,
  fcmOutcome,
  JWT_CLOCK_SKEW_S,
  OAUTH_FAILURE_TTL_S,
  parseServiceAccount,
  sendFcmMessage,
  signJwt,
  TOKEN_LIFETIME_S,
  TOKEN_URL,
  type ServiceAccount,
} from './fcm.ts'
import { deliverAll, type DueNotification } from './notifications.ts'

const toPem = (der: ArrayBuffer): string => {
  const base64 = btoa(String.fromCharCode(...new Uint8Array(der)))
  return `-----BEGIN PRIVATE KEY-----\n${base64.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n`
}

let account: ServiceAccount
let publicKey: CryptoKey

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )
  publicKey = pair.publicKey
  account = {
    project_id: 'proyecto-demo',
    client_email: 'sa@proyecto-demo.iam.gserviceaccount.com',
    private_key: toPem(await crypto.subtle.exportKey('pkcs8', pair.privateKey)),
    private_key_id: 'kid-1',
  }
})

const decode = (part: string): Record<string, unknown> =>
  JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')))

describe('parseServiceAccount', () => {
  it('lee una cuenta válida', () => {
    expect(parseServiceAccount(JSON.stringify(account))).toEqual(account)
  })
  it.each([
    ['vacío', ''],
    ['texto roto', '{no es json'],
    ['sin private_key', JSON.stringify({ project_id: 'p', client_email: 'e' })],
    ['clave que no es PKCS#8', JSON.stringify({ project_id: 'p', client_email: 'e', private_key: 'abc' })],
    ['sin project_id', JSON.stringify({ client_email: 'e', private_key: account?.private_key })],
    ['no es un objeto', '[1]'],
  ])('devuelve null con %s', (_name, raw) => {
    expect(parseServiceAccount(raw)).toBeNull()
  })
})

describe('base64UrlEncode', () => {
  it('no deja +, / ni =', () => {
    expect(base64UrlEncode(new Uint8Array([251, 255, 254]))).toBe('-__-')
    expect(base64UrlEncode('a')).toBe('YQ')
  })
})

describe('signJwt', () => {
  it('firma RS256 verificable con la clave pública y con los claims esperados', async () => {
    const jwt = await signJwt(account, 1000)
    const [header, claims, signature] = jwt.split('.')
    expect(decode(header)).toEqual({ alg: 'RS256', typ: 'JWT', kid: 'kid-1' })
    const iat = 1000 - JWT_CLOCK_SKEW_S
    expect(decode(claims)).toEqual({
      iss: account.client_email,
      scope: FCM_SCOPE,
      aud: TOKEN_URL,
      iat,
      exp: iat + TOKEN_LIFETIME_S,
    })
    const bytes = Uint8Array.from(atob(signature.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - (signature.length % 4)) % 4)), (c) => c.charCodeAt(0))
    const ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      publicKey,
      bytes,
      new TextEncoder().encode(`${header}.${claims}`),
    )
    expect(ok).toBe(true)
  })

  it('sin private_key_id no pone kid', async () => {
    const { private_key_id: _omit, ...rest } = account
    const [header] = (await signJwt(rest, 1000)).split('.')
    expect(decode(header)).toEqual({ alg: 'RS256', typ: 'JWT' })
  })
})

describe('createTokenSource', () => {
  const okResponse = (token = 'ya29.x', expires = 3600) =>
    new Response(JSON.stringify({ access_token: token, expires_in: expires }), { status: 200 })

  it('cachea el token: dos get() hacen un solo fetch, con el grant correcto', async () => {
    const fetchFn = vi.fn(async () => okResponse())
    const source = createTokenSource(account, fetchFn as unknown as typeof fetch, () => 1000)
    expect(await source.get()).toBe('ya29.x')
    expect(await source.get()).toBe('ya29.x')
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(TOKEN_URL)
    const body = new URLSearchParams(init.body as string)
    expect(body.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer')
    expect(body.get('assertion')?.split('.')).toHaveLength(3)
  })

  it('renueva cuando faltan menos de 5 minutos', async () => {
    let now = 1000
    const fetchFn = vi.fn(async () => okResponse())
    const source = createTokenSource(account, fetchFn as unknown as typeof fetch, () => now)
    await source.get()
    now = 1000 + 3600 - 200
    await source.get()
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('comparte la petición en vuelo', async () => {
    const fetchFn = vi.fn(async () => okResponse())
    const source = createTokenSource(account, fetchFn as unknown as typeof fetch, () => 1000)
    const [a, b] = await Promise.all([source.get(), source.get()])
    expect(a).toBe(b)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('si Google responde mal devuelve null y no reintenta durante 60 s (A7), después sí', async () => {
    let now = 1000
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 400 }))
      .mockResolvedValueOnce(okResponse('segundo'))
    const source = createTokenSource(account, fetchFn as unknown as typeof fetch, () => now)
    expect(await source.get()).toBeNull()
    now = 1000 + OAUTH_FAILURE_TTL_S - 1
    expect(await source.get()).toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(1)
    now = 1000 + OAUTH_FAILURE_TTL_S
    expect(await source.get()).toBe('segundo')
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('invalidate() también olvida el fallo de OAuth', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 400 }))
      .mockResolvedValueOnce(okResponse('segundo'))
    const source = createTokenSource(account, fetchFn as unknown as typeof fetch, () => 1000)
    expect(await source.get()).toBeNull()
    source.invalidate()
    expect(await source.get()).toBe('segundo')
  })

  it('una respuesta sin access_token o una red caída dan null', async () => {
    const sinToken = createTokenSource(
      account,
      (async () => new Response('{}', { status: 200 })) as unknown as typeof fetch,
      () => 1000,
    )
    expect(await sinToken.get()).toBeNull()
    const caida = createTokenSource(
      account,
      (async () => {
        throw new Error('red')
      }) as unknown as typeof fetch,
      () => 1000,
    )
    expect(await caida.get()).toBeNull()
  })

  it('invalidate() fuerza un fetch nuevo', async () => {
    const fetchFn = vi.fn(async () => okResponse())
    const source = createTokenSource(account, fetchFn as unknown as typeof fetch, () => 1000)
    await source.get()
    source.invalidate()
    await source.get()
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })
})

describe('buildFcmMessage', () => {
  it('lleva canal, ttl, collapse_key y data solo con strings', () => {
    const payload = { title: 'T', body: 'B', url: '/stock?sitio=freezer', tag: 'thaw-2026-11-17', channel: 'descongelar' as const, color: '#3A86C8' }
    const { message } = buildFcmMessage('tok', payload, 14_400, payload.tag)
    expect(message.token).toBe('tok')
    expect(message.notification).toEqual({ title: 'T', body: 'B' })
    expect(message.android).toEqual({
      priority: 'high',
      ttl: '14400s',
      collapse_key: 'thaw-2026-11-17',
      notification: { channel_id: 'descongelar', tag: 'thaw-2026-11-17', color: '#3A86C8' },
    })
    expect(Object.values(message.data).every((value) => typeof value === 'string')).toBe(true)
    expect(message.data).toEqual({ url: payload.url, tag: payload.tag })
  })

  it('un canal desconocido cae en el canal por defecto', () => {
    const payload = { title: 'T', body: 'B', url: '/', tag: 't', channel: 'otro' as never, color: '#2F7D4F' }
    expect(buildFcmMessage('tok', payload, 60, 't').message.android.notification.channel_id).toBe(ANDROID_CHANNEL_ID)
  })
})

describe('fcmOutcome', () => {
  const fcmError = (errorCode: string, extra: unknown[] = []) => ({
    error: { status: 'X', details: [...extra, { '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode }] },
  })
  const tokenViolation = {
    '@type': 'type.googleapis.com/google.rpc.BadRequest',
    fieldViolations: [{ field: 'message.token', description: 'invalid' }],
  }

  it('200 es enviado', () => {
    expect(fcmOutcome(200, { name: 'x' })).toEqual({ ok: true, gone: false, code: 'ok', config: false })
  })
  it('404 UNREGISTERED (en details) es gone', () => {
    expect(fcmOutcome(404, fcmError('UNREGISTERED'))).toEqual({ ok: false, gone: true, code: 'UNREGISTERED', config: false })
  })
  it('UNREGISTERED con otro estado también es gone', () => {
    expect(fcmOutcome(400, { error: { details: [{ errorCode: 'UNREGISTERED' }] } }).gone).toBe(true)
  })
  it('A2: un 404 sin código (project_id erróneo) NO es gone: es un fallo de configuración', () => {
    expect(fcmOutcome(404, { error: { status: 'NOT_FOUND' } })).toEqual({
      ok: false,
      gone: false,
      code: 'NOT_FOUND',
      config: true,
    })
    expect(fcmOutcome(404, null)).toMatchObject({ gone: false, config: true })
  })
  it('A3: SENDER_ID_MISMATCH (403) es gone', () => {
    expect(fcmOutcome(403, fcmError('SENDER_ID_MISMATCH'))).toMatchObject({ gone: true, code: 'SENDER_ID_MISMATCH', config: false })
  })
  it('A3: INVALID_ARGUMENT es gone solo si señala message.token', () => {
    expect(fcmOutcome(400, fcmError('INVALID_ARGUMENT', [tokenViolation]))).toMatchObject({ gone: true })
    const otherField = { fieldViolations: [{ field: 'message.data', description: 'x' }] }
    expect(fcmOutcome(400, fcmError('INVALID_ARGUMENT', [otherField]))).toMatchObject({ gone: false })
    expect(fcmOutcome(400, { error: { status: 'INVALID_ARGUMENT' } })).toEqual({
      ok: false,
      gone: false,
      code: 'INVALID_ARGUMENT',
      config: false,
    })
  })
  it('503 sin cuerpo o con cuerpo no JSON falla sin borrar', () => {
    expect(fcmOutcome(503, null)).toEqual({ ok: false, gone: false, code: 'UNKNOWN', config: false })
    expect(fcmOutcome(503, 'texto')).toEqual({ ok: false, gone: false, code: 'UNKNOWN', config: false })
  })
})

describe('sendFcmMessage', () => {
  const payload = { title: 'T', body: 'B', url: '/x', tag: 'tag-1' }
  const tokens = (value: string | null = 'access') => ({ get: vi.fn(async () => value), invalidate: vi.fn() })
  const respond = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status }))
  const run = (fetchFn: ReturnType<typeof respond>, source: ReturnType<typeof tokens>, log = vi.fn()) =>
    sendFcmMessage(account, source, fetchFn as unknown as typeof fetch, 'tok-largo-de-fcm-0001', payload, 60, log)

  it('un 200 es ok y llama al proyecto con el token de acceso', async () => {
    const fetchFn = respond(200, { name: 'm' })
    expect(await run(fetchFn, tokens())).toEqual({ ok: true, gone: false })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`)
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer access')
  })
  it('A7: un 401 invalida el access token en caché', async () => {
    const source = tokens()
    expect(await run(respond(401, { error: { status: 'UNAUTHENTICATED' } }), source)).toEqual({ ok: false, gone: false })
    expect(source.invalidate).toHaveBeenCalledTimes(1)
  })
  it('sin access token falla sin llamar a FCM', async () => {
    const fetchFn = respond(200)
    const log = vi.fn()
    expect(await run(fetchFn, tokens(null), log)).toEqual({ ok: false, gone: false })
    expect(fetchFn).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith({ step: 'oauth' })
  })
  it('A2: un 404 sin código se registra como config y no borra', async () => {
    const log = vi.fn()
    expect(await run(respond(404, { error: { status: 'NOT_FOUND' } }), tokens(), log)).toEqual({ ok: false, gone: false })
    expect(log).toHaveBeenCalledWith({ step: 'config', reason: 'fcm' })
  })
  it('UNREGISTERED marca gone y no se registra como fallo', async () => {
    const log = vi.fn()
    const body = { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }
    expect(await run(respond(404, body), tokens(), log)).toEqual({ ok: false, gone: true })
    expect(log).not.toHaveBeenCalled()
  })
  it('una red caída falla sin lanzar y sin datos en el log', async () => {
    const log = vi.fn()
    const fetchFn = vi.fn(async () => {
      throw new Error('red')
    })
    expect(await run(fetchFn as unknown as ReturnType<typeof respond>, tokens(), log)).toEqual({ ok: false, gone: false })
    expect(log).toHaveBeenCalledWith({ step: 'push', channel: 'fcm', status: 0 })
  })
})

describe('deliverAll con canales mixtos', () => {
  it('cuenta las dos y marca gone solo la fcm UNREGISTERED', async () => {
    const due: DueNotification = {
      log_id: 1,
      user_id: 'u1',
      kind: 'thaw',
      meal_date: '2026-11-17',
      meal: null,
      today: '2026-11-16',
      items: [],
      subscriptions: [
        { id: 'w', channel: 'web', endpoint: 'https://push.test/w', p256dh: 'p', auth: 'a' },
        { id: 'f', channel: 'fcm', endpoint: 'token-largo-de-fcm-0001', p256dh: null, auth: null },
      ],
    }
    const recorded: unknown[] = []
    const total = await deliverAll(
      [due],
      async (_due, sub) =>
        sub.channel === 'web'
          ? { ok: true, gone: false }
          : { ok: false, gone: fcmOutcome(404, { error: { details: [{ errorCode: 'UNREGISTERED' }] } }).gone },
      async (result) => {
        recorded.push(result)
        return null
      },
    )
    expect(total).toEqual({ sent: 1, failed: 1 })
    expect(recorded).toEqual([{ log_id: 1, sent: 1, failed: 1, gone: ['f'] }])
  })
})

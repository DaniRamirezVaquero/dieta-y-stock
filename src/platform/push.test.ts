import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  base64UrlToBytes,
  fetchFreshToken,
  FCM_TOKEN_KEY,
  nativePush,
  CHANNELS,
  PUSH_CHANNEL_ID,
  PUSH_DENIED,
  PUSH_DENIED_NATIVE,
  PUSH_FAILED,
  PUSH_UNSUBSCRIBE_FAILED,
  pushPlatform,
  TOKEN_TIMEOUT_MS,
  webPush,
} from '@/platform/push'

const cap = vi.hoisted(() => ({ native: false, plugin: true }))
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => cap.native, isPluginAvailable: () => cap.plugin },
}))

type Handler = (event: never) => void
const fakePlugin = vi.hoisted(() => ({
  handlers: {} as Record<string, Handler>,
  removed: [] as string[],
  permission: 'prompt' as string,
  requested: 'granted' as string,
  onRegister: null as null | ((emit: (name: string, event: unknown) => void) => void),
  reset() {
    this.handlers = {}
    this.removed = []
    this.permission = 'prompt'
    this.requested = 'granted'
    this.onRegister = null
  },
}))
const pluginMock = vi.hoisted(() => ({
  checkPermissions: vi.fn(async () => ({ receive: fakePlugin.permission })),
  requestPermissions: vi.fn(async () => ({ receive: fakePlugin.requested })),
  createChannel: vi.fn(async () => {}),
  addListener: vi.fn(async (name: string, handler: Handler) => {
    fakePlugin.handlers[name] = handler
    return { remove: async () => void fakePlugin.removed.push(name) }
  }),
  register: vi.fn(async () => {
    fakePlugin.onRegister?.((name, event) => fakePlugin.handlers[name]?.(event as never))
  }),
  unregister: vi.fn(async () => {}),
  removeAllDeliveredNotifications: vi.fn(async () => {}),
}))
// `then` como en el proxy de Capacitor (un «método» que nunca responde): si el código devolviera el plugin suelto de una
// promesa, los tests se quedarían colgados.
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: { ...pluginMock, then: () => {} } }))

// 65 bytes que empiezan por 0x04 (clave pública P-256 sin comprimir) en base64url.
const RAW = new Uint8Array(65).fill(7)
RAW[0] = 4
const KEY = btoa(String.fromCharCode(...RAW)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

type FakeSubscription = { endpoint: string; toJSON: () => unknown; unsubscribe: () => Promise<boolean> }

const subscription = (overrides: Partial<FakeSubscription> = {}): FakeSubscription => ({
  endpoint: 'https://push.example.test/abc',
  toJSON: () => ({ endpoint: 'https://push.example.test/abc', keys: { p256dh: 'p256', auth: 'authkey' } }),
  unsubscribe: async () => true,
  ...overrides,
})

function installBrowser(options: {
  permission?: NotificationPermission
  request?: NotificationPermission
  current?: FakeSubscription | null
  subscribe?: () => Promise<FakeSubscription>
  registration?: boolean
}) {
  const pushManager = {
    getSubscription: vi.fn(async () => options.current ?? null),
    subscribe: vi.fn(options.subscribe ?? (async () => subscription())),
  }
  vi.stubGlobal('navigator', {
    serviceWorker: { getRegistration: vi.fn(async () => (options.registration === false ? undefined : { pushManager })) },
  })
  vi.stubGlobal('PushManager', class {})
  vi.stubGlobal(
    'Notification',
    Object.assign(class {}, {
      permission: options.permission ?? 'default',
      requestPermission: vi.fn(async () => options.request ?? 'granted'),
    }),
  )
  return pushManager
}

beforeEach(() => {
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', KEY)
  cap.native = false
  cap.plugin = true
  fakePlugin.reset()
  Object.values(pluginMock).forEach((mock) => mock.mockClear())
  localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('base64UrlToBytes', () => {
  it('convierte una clave de 87 caracteres en 65 bytes que empiezan por 0x04', () => {
    expect(KEY).toHaveLength(87)
    const bytes = base64UrlToBytes(KEY)
    expect(bytes).toHaveLength(65)
    expect(bytes[0]).toBe(4)
    expect(Array.from(bytes)).toEqual(Array.from(RAW))
  })
})

describe('webPush.state', () => {
  it('sin service worker registrado no está disponible', async () => {
    installBrowser({ registration: false })
    expect(await webPush.state()).toBe('unsupported')
  })

  it('sin la API del navegador no está disponible', async () => {
    vi.stubGlobal('navigator', {})
    expect(await webPush.state()).toBe('unsupported')
  })

  it('sin clave pública no está disponible', async () => {
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', '')
    installBrowser({})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await webPush.state()).toBe('unsupported')
    error.mockRestore()
  })

  it('permiso denegado', async () => {
    installBrowser({ permission: 'denied' })
    expect(await webPush.state()).toBe('denied')
  })

  it('sin suscripción pide activar; con suscripción está activo', async () => {
    installBrowser({})
    expect(await webPush.state()).toBe('prompt')
    installBrowser({ permission: 'granted', current: subscription() })
    expect(await webPush.state()).toBe('subscribed')
  })
})

describe('webPush.state — fallos', () => {
  it('si el navegador lanza al leer la suscripción, no está disponible (no se queda cargando)', async () => {
    const pushManager = installBrowser({})
    pushManager.getSubscription.mockRejectedValue(new Error('boom'))
    expect(await webPush.state()).toBe('unsupported')
  })
})

describe('webPush.endpoint', () => {
  it('devuelve el endpoint de la suscripción del navegador, o null', async () => {
    installBrowser({ current: subscription() })
    expect(await webPush.endpoint()).toBe('https://push.example.test/abc')
    installBrowser({})
    expect(await webPush.endpoint()).toBeNull()
    installBrowser({ registration: false })
    expect(await webPush.endpoint()).toBeNull()
  })

  it('si el navegador lanza, null', async () => {
    const pushManager = installBrowser({})
    pushManager.getSubscription.mockRejectedValue(new Error('boom'))
    expect(await webPush.endpoint()).toBeNull()
  })
})

describe('webPush.subscribe', () => {
  it('pide permiso, suscribe con la clave y devuelve endpoint y claves', async () => {
    const pushManager = installBrowser({})
    const result = await webPush.subscribe()
    expect(result.data).toEqual({ channel: 'web', endpoint: 'https://push.example.test/abc', p256dh: 'p256', auth: 'authkey' })
    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
  })

  it('si no concede el permiso, no suscribe', async () => {
    const pushManager = installBrowser({ request: 'denied' })
    const result = await webPush.subscribe()
    expect(result.error?.message).toBe(PUSH_DENIED)
    expect(pushManager.subscribe).not.toHaveBeenCalled()
  })

  it('un fallo del navegador se resume en un mensaje', async () => {
    installBrowser({ subscribe: async () => Promise.reject(new Error('boom')) })
    expect((await webPush.subscribe()).error?.message).toBe(PUSH_FAILED)
  })

  it('una suscripción sin claves es un fallo', async () => {
    installBrowser({ subscribe: async () => subscription({ toJSON: () => ({ endpoint: 'https://x.test/a' }) }) })
    expect((await webPush.subscribe()).error?.message).toBe(PUSH_FAILED)
  })

  it('sin service worker falla sin pedir permiso', async () => {
    installBrowser({ registration: false })
    expect((await webPush.subscribe()).error?.message).toBe(PUSH_FAILED)
  })
})

describe('webPush.unsubscribe', () => {
  it('devuelve el endpoint que quita', async () => {
    installBrowser({ current: subscription() })
    expect((await webPush.unsubscribe()).data).toBe('https://push.example.test/abc')
  })

  it('sin suscripción o sin service worker devuelve null', async () => {
    installBrowser({})
    expect((await webPush.unsubscribe()).data).toBeNull()
    installBrowser({ registration: false })
    expect((await webPush.unsubscribe()).data).toBeNull()
  })

  it('un fallo al quitarla es un error', async () => {
    installBrowser({ current: subscription({ unsubscribe: async () => Promise.reject(new Error('x')) }) })
    expect((await webPush.unsubscribe()).error?.message).toBe(PUSH_UNSUBSCRIBE_FAILED)
  })
})

describe('webPush.subscribe (canal)', () => {
  it('devuelve el canal web con endpoint y claves', async () => {
    installBrowser({})
    expect((await webPush.subscribe()).data).toEqual({
      channel: 'web',
      endpoint: 'https://push.example.test/abc',
      p256dh: 'p256',
      auth: 'authkey',
    })
  })
})

describe('pushPlatform', () => {
  it('elige la plataforma nativa en el APK y la web en el navegador', () => {
    cap.native = true
    expect(pushPlatform()).toBe(nativePush)
    cap.native = false
    expect(pushPlatform()).toBe(webPush)
  })
})

describe('nativePush', () => {
  beforeEach(() => {
    cap.native = true
  })
  const emitToken = (value: string) => {
    fakePlugin.onRegister = (emit) => emit('registration', { value })
  }

  it('state: el APK de la fase 12a (sin plugin) o el navegador dan unsupported', async () => {
    cap.plugin = false
    expect(await nativePush.state()).toBe('unsupported')
    cap.plugin = true
    cap.native = false
    expect(await nativePush.state()).toBe('unsupported')
  })

  it('state: denied, prompt (incluido prompt-with-rationale) y subscribed', async () => {
    fakePlugin.permission = 'denied'
    expect(await nativePush.state()).toBe('denied')
    fakePlugin.permission = 'prompt-with-rationale'
    expect(await nativePush.state()).toBe('prompt')
    fakePlugin.permission = 'granted'
    expect(await nativePush.state()).toBe('prompt')
    localStorage.setItem(FCM_TOKEN_KEY, 'tok')
    expect(await nativePush.state()).toBe('subscribed')
  })

  it('A6: state: si el plugin está pero lanza, prompt (se puede reintentar), no «actualiza la app»', async () => {
    pluginMock.checkPermissions.mockRejectedValueOnce(new Error('x'))
    expect(await nativePush.state()).toBe('prompt')
  })

  it('endpoint: el token guardado, o null', async () => {
    expect(await nativePush.endpoint()).toBeNull()
    localStorage.setItem(FCM_TOKEN_KEY, 'tok')
    expect(await nativePush.endpoint()).toBe('tok')
  })

  it('subscribe: permiso denegado', async () => {
    fakePlugin.requested = 'denied'
    expect((await nativePush.subscribe()).error?.message).toBe(PUSH_DENIED_NATIVE)
    expect(pluginMock.register).not.toHaveBeenCalled()
  })

  it('subscribe: crea el canal, guarda el token y quita los listeners', async () => {
    emitToken('tok-123')
    const result = await nativePush.subscribe()
    expect(result.data).toEqual({ channel: 'fcm', endpoint: 'tok-123', native_ui: true })
    expect(pluginMock.createChannel).toHaveBeenCalledWith(expect.objectContaining({ id: PUSH_CHANNEL_ID, importance: 4 }))
    expect((pluginMock.createChannel.mock.calls as unknown as Array<[{ id: string }]>).map(([channel]) => channel.id).sort()).toEqual(
      CHANNELS.map((channel) => channel.id).sort(),
    )
    expect(localStorage.getItem(FCM_TOKEN_KEY)).toBe('tok-123')
    expect(fakePlugin.removed.sort()).toEqual(['registration', 'registrationError'])
  })

  it('subscribe: registrationError es un fallo', async () => {
    fakePlugin.onRegister = (emit) => emit('registrationError', { error: 'x' })
    expect((await nativePush.subscribe()).error?.message).toBe(PUSH_FAILED)
  })

  it('subscribe: sin evento en 10 s es un fallo', async () => {
    vi.useFakeTimers()
    try {
      const pending = nativePush.subscribe()
      await vi.advanceTimersByTimeAsync(TOKEN_TIMEOUT_MS + 1)
      expect((await pending).error?.message).toBe(PUSH_FAILED)
    } finally {
      vi.useRealTimers()
    }
  })

  it('A4: los listeners que llegan después del timeout se quitan al instante', async () => {
    vi.useFakeTimers()
    try {
      let release: () => void = () => {}
      const slow = new Promise<void>((resolve) => {
        release = resolve
      })
      pluginMock.addListener.mockImplementationOnce(async (name: string, handler: (event: never) => void) => {
        await slow
        fakePlugin.handlers[name] = handler
        return { remove: async () => void fakePlugin.removed.push(name) }
      })
      const pending = nativePush.subscribe()
      await vi.advanceTimersByTimeAsync(TOKEN_TIMEOUT_MS + 1)
      expect((await pending).error?.message).toBe(PUSH_FAILED)
      expect(fakePlugin.removed).toEqual([])
      release()
      await vi.advanceTimersByTimeAsync(10)
      expect(fakePlugin.removed.sort()).toEqual(['registration', 'registrationError'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('subscribe: sin plugin o si lanza es un fallo', async () => {
    cap.plugin = false
    expect((await nativePush.subscribe()).error?.message).toBe(PUSH_FAILED)
    cap.plugin = true
    pluginMock.requestPermissions.mockRejectedValueOnce(new Error('x'))
    expect((await nativePush.subscribe()).error?.message).toBe(PUSH_FAILED)
  })

  it('unsubscribe: da de baja, borra el token local y lo devuelve', async () => {
    localStorage.setItem(FCM_TOKEN_KEY, 'tok')
    expect((await nativePush.unsubscribe()).data).toBe('tok')
    expect(pluginMock.unregister).toHaveBeenCalled()
    expect(localStorage.getItem(FCM_TOKEN_KEY)).toBeNull()
  })

  it('unsubscribe: si unregister lanza es un error', async () => {
    pluginMock.unregister.mockRejectedValueOnce(new Error('x'))
    expect((await nativePush.unsubscribe()).error?.message).toBe(PUSH_UNSUBSCRIBE_FAILED)
  })

  it('unsubscribe: sin plugin devuelve el token sin tocar nada', async () => {
    cap.plugin = false
    localStorage.setItem(FCM_TOKEN_KEY, 'tok')
    expect((await nativePush.unsubscribe()).data).toBe('tok')
    expect(pluginMock.unregister).not.toHaveBeenCalled()
  })
})

describe('fetchFreshToken', () => {
  beforeEach(() => {
    cap.native = true
  })

  it('con permiso concedido devuelve el token actual', async () => {
    fakePlugin.permission = 'granted'
    fakePlugin.onRegister = (emit) => emit('registration', { value: 'fresh' })
    expect(await fetchFreshToken()).toBe('fresh')
  })

  it('sin permiso, sin plugin o si falla devuelve null', async () => {
    expect(await fetchFreshToken()).toBeNull()
    fakePlugin.permission = 'granted'
    pluginMock.createChannel.mockRejectedValueOnce(new Error('x'))
    expect(await fetchFreshToken()).toBeNull()
    cap.plugin = false
    expect(await fetchFreshToken()).toBeNull()
  })
})

describe('canales de Android', () => {
  it('sus ids coinciden con los que usa el servidor (ANDROID_CHANNEL_IDS)', async () => {
    const { ANDROID_CHANNEL_IDS } = await import('../../supabase/functions/_shared/fcm.ts')
    expect([...ANDROID_CHANNEL_IDS].sort()).toEqual(CHANNELS.map((channel) => channel.id).sort())
  })
})

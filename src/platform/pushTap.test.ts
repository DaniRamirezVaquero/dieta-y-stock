import { beforeEach, describe, expect, it, vi } from 'vitest'
import { registerPushTap, safeAppPath } from '@/platform/pushTap'

const cap = vi.hoisted(() => ({ native: true, plugin: true }))
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => cap.native, isPluginAvailable: () => cap.plugin },
}))

type TapEvent = { notification: { data?: Record<string, unknown> } }
const plugin = vi.hoisted(() => ({
  listener: null as null | ((event: TapEvent) => void),
  addListener: vi.fn(async (_name: string, handler: (event: TapEvent) => void) => {
    plugin.listener = handler
    return { remove: async () => {} }
  }),
}))
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: plugin }))

const ORIGIN = 'https://app.test'

describe('safeAppPath', () => {
  it('deja pasar rutas de la propia app con su consulta', () => {
    expect(safeAppPath('/stock?sitio=freezer', ORIGIN)).toBe('/stock?sitio=freezer')
    expect(safeAppPath('/ficha/2026-11-17/lunch#x', ORIGIN)).toBe('/ficha/2026-11-17/lunch#x')
    expect(safeAppPath('/pendientes', ORIGIN)).toBe('/pendientes')
    expect(safeAppPath(`${ORIGIN}/stock`, ORIGIN)).toBe('/stock')
  })

  it.each([['//evil.test'], ['https://otro.test/x'], ['javascript:alert(1)'], [undefined], ['/\\evil'], [42]])(
    'rechaza %s y vuelve a la raíz',
    (url) => {
      expect(safeAppPath(url, ORIGIN)).toBe('/')
    },
  )
})

describe('registerPushTap', () => {
  beforeEach(() => {
    cap.native = true
    cap.plugin = true
    plugin.listener = null
    plugin.addListener.mockClear()
  })

  it('navega a la ruta del aviso', async () => {
    const navigate = vi.fn()
    registerPushTap(navigate)
    await vi.waitFor(() => expect(plugin.listener).not.toBeNull())
    plugin.listener?.({ notification: { data: { url: '/ficha/2026-11-17/lunch' } } })
    expect(navigate).toHaveBeenCalledWith('/ficha/2026-11-17/lunch')
  })

  it('una ruta ajena o sin datos va a la raíz', async () => {
    const navigate = vi.fn()
    registerPushTap(navigate)
    await vi.waitFor(() => expect(plugin.listener).not.toBeNull())
    plugin.listener?.({ notification: { data: { url: 'https://otro.test/x' } } })
    plugin.listener?.({ notification: {} })
    expect(navigate).toHaveBeenNthCalledWith(1, '/')
    expect(navigate).toHaveBeenNthCalledWith(2, '/')
  })

  it('en la web o sin el plugin no añade listener', async () => {
    cap.native = false
    registerPushTap(vi.fn())
    cap.native = true
    cap.plugin = false
    registerPushTap(vi.fn())
    await Promise.resolve()
    expect(plugin.addListener).not.toHaveBeenCalled()
  })
})

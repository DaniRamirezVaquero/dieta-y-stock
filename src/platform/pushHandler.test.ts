import { describe, expect, it, vi } from 'vitest'
import source from '../../public/push-handler.js?raw'

// public/push-handler.js es un script del service worker: se evalúa con un `self` falso.
const ORIGIN = 'https://app.example.test'

type Listener = (event: unknown) => void

function loadHandler() {
  const listeners: Record<string, Listener> = {}
  const openWindow = vi.fn(async () => undefined)
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: Listener) => {
      listeners[type] = listener
    },
    registration: { showNotification: vi.fn(async () => undefined) },
    clients: { matchAll: vi.fn(async () => []), openWindow },
  }
  new Function('self', source)(self)
  return { listeners, self, openWindow }
}

async function clickTarget(url: unknown): Promise<string> {
  const { listeners, openWindow } = loadHandler()
  let done: Promise<unknown> = Promise.resolve()
  listeners.notificationclick({
    notification: { close: vi.fn(), data: { url } },
    waitUntil: (promise: Promise<unknown>) => {
      done = promise
    },
  })
  await done
  return (openWindow.mock.calls[0] as unknown as [string])[0]
}

describe('push-handler: destino del aviso', () => {
  it('abre la ruta de la app tal cual', async () => {
    expect(await clickTarget('/ficha/2026-11-17/lunch?x=1')).toBe(`${ORIGIN}/ficha/2026-11-17/lunch?x=1`)
  })

  it.each(['//evil.com', '/\\evil.com', '\\\\evil.com', 'https://evil.com/x', 'javascript:alert(1)', 42, undefined])(
    'un destino de otro origen (%s) se cambia por la portada',
    async (url) => {
      expect(await clickTarget(url)).toBe(`${ORIGIN}/`)
    },
  )

  // El segundo aviso del batido comparte tag con el primero: sin renotify lo sustituiría sin sonar.
  it.each([
    ['con tag vuelve a sonar al sustituir', 'shake-2026-11-17', true],
    ['sin tag no pide renotify (el navegador lanzaría un error)', undefined, false],
  ])('%s', (_name, tag, renotify) => {
    const { listeners, self } = loadHandler()
    listeners.push({ data: { json: () => ({ title: 'T', body: 'B', tag }) }, waitUntil: vi.fn() })
    const options = self.registration.showNotification.mock.calls[0] as unknown as [string, { renotify: boolean }]
    expect(options[1].renotify).toBe(renotify)
  })

  it('guarda en el aviso solo la ruta segura', async () => {
    const { listeners, self } = loadHandler()
    listeners.push({
      data: { json: () => ({ title: 'T', body: 'B', tag: 'x', url: '/\\evil.com' }) },
      waitUntil: vi.fn(),
    })
    const options = self.registration.showNotification.mock.calls[0] as unknown as [string, { data: { url: string } }]
    expect(options[1].data.url).toBe('/')
  })

  it('pasa como mucho 2 acciones de texto corto y descarta las inválidas', () => {
    const { listeners, self } = loadHandler()
    listeners.push({
      data: {
        json: () => ({
          title: 'T',
          actions: [{ action: 'open', title: 'Ver la compra' }, { action: 1 }, { action: 'b', title: 'B' }, { action: 'c', title: 'C' }],
        }),
      },
      waitUntil: vi.fn(),
    })
    const options = self.registration.showNotification.mock.calls[0] as unknown as [string, { actions: unknown[] }]
    expect(options[1].actions).toEqual([
      { action: 'open', title: 'Ver la compra' },
      { action: 'b', title: 'B' },
    ])
  })

  it('sin acciones no pide ninguna', () => {
    const { listeners, self } = loadHandler()
    listeners.push({ data: { json: () => ({ title: 'T' }) }, waitUntil: vi.fn() })
    const options = self.registration.showNotification.mock.calls[0] as unknown as [string, { actions: unknown[] }]
    expect(options[1].actions).toEqual([])
  })
})

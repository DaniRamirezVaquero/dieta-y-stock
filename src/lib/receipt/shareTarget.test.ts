import { describe, expect, it, vi } from 'vitest'
import code from '../../../public/share-target.js?raw'

// Ejecuta public/share-target.js con un `self` y unas cachés falsos y devuelve su listener de fetch.
function load() {
  const put = vi.fn(async () => undefined)
  const fakeCaches = { open: vi.fn(async () => ({ put })) }
  let listener: ((event: unknown) => void) | undefined
  const fakeSelf = { addEventListener: (type: string, fn: (event: unknown) => void) => type === 'fetch' && (listener = fn) }
  new Function('self', 'caches', code)(fakeSelf, fakeCaches)
  if (!listener) throw new Error('el script no registra un listener de fetch')
  return { listener, put, fakeCaches }
}

function run(listener: (event: unknown) => void, request: Request) {
  let response: Promise<Response> | undefined
  listener({ request, respondWith: (promise: Promise<Response>) => (response = promise) })
  return response
}

const URL_SHARE = 'http://localhost/stock/ticket/compartido'

describe('share-target.js', () => {
  it('guarda el PDF compartido en la caché y redirige a la revisión', async () => {
    const { listener, put, fakeCaches } = load()
    const form = new FormData()
    form.append('ticket', new File(['%PDF'], 'ticket 1.pdf', { type: 'application/pdf' }))
    const response = await run(listener, new Request(URL_SHARE, { method: 'POST', body: form }))

    expect(response?.status).toBe(303)
    expect(response?.headers.get('location')).toMatch(/\/stock\/ticket\?compartido=1$/)
    expect(fakeCaches.open).toHaveBeenCalledWith('ticket-compartido')
    const [key, stored] = put.mock.calls[0] as unknown as [string, Response]
    expect(key).toBe('/ticket-compartido.pdf')
    expect(stored.headers.get('content-type')).toBe('application/pdf')
    expect(decodeURIComponent(stored.headers.get('x-file-name') ?? '')).toBe('ticket 1.pdf')
  })

  it('redirige a ?compartido=error si el POST no trae archivo', async () => {
    const { listener, put } = load()
    const form = new FormData()
    form.append('ticket', 'texto')
    const response = await run(listener, new Request(URL_SHARE, { method: 'POST', body: form }))
    expect(response?.headers.get('location')).toMatch(/\?compartido=error$/)
    expect(put).not.toHaveBeenCalled()
  })

  it('redirige a ?compartido=error si falla la caché', async () => {
    const { listener, fakeCaches } = load()
    fakeCaches.open.mockRejectedValue(new Error('boom'))
    const form = new FormData()
    form.append('ticket', new File(['x'], 'a.pdf'))
    const response = await run(listener, new Request(URL_SHARE, { method: 'POST', body: form }))
    expect(response?.status).toBe(303)
    expect(response?.headers.get('location')).toMatch(/\?compartido=error$/)
  })

  it('ignora un GET o un POST a otra ruta', () => {
    const { listener } = load()
    expect(run(listener, new Request(URL_SHARE))).toBeUndefined()
    expect(run(listener, new Request('http://localhost/otra', { method: 'POST', body: 'x' }))).toBeUndefined()
  })
})

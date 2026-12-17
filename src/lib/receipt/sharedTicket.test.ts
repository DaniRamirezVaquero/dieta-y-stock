import { afterEach, describe, expect, it, vi } from 'vitest'
import { takeSharedTicket } from './sharedTicket'

afterEach(() => vi.unstubAllGlobals())

function fakeCaches(stored: Response | undefined) {
  const cache = { match: vi.fn(async () => stored), delete: vi.fn(async () => true) }
  vi.stubGlobal('caches', { open: vi.fn(async () => cache) })
  return cache
}

describe('takeSharedTicket', () => {
  it('devuelve el PDF compartido con su nombre y lo borra de la caché', async () => {
    const cache = fakeCaches(
      new Response('%PDF', { headers: { 'content-type': 'application/pdf', 'x-file-name': encodeURIComponent('20261024 Mercadona 127,72 €.pdf') } }),
    )
    const file = await takeSharedTicket()
    expect(file?.name).toBe('20261024 Mercadona 127,72 €.pdf')
    expect(file?.type).toBe('application/pdf')
    expect(await file?.text()).toBe('%PDF')
    expect(cache.delete).toHaveBeenCalledWith('/ticket-compartido.pdf')
  })

  it('usa un nombre por defecto si falta la cabecera', async () => {
    fakeCaches(new Response('x'))
    expect((await takeSharedTicket())?.name).toBe('ticket.pdf')
  })

  it('devuelve null si no hay nada guardado', async () => {
    const cache = fakeCaches(undefined)
    expect(await takeSharedTicket()).toBeNull()
    expect(cache.delete).not.toHaveBeenCalled()
  })

  it('devuelve null si el navegador no tiene caché', async () => {
    vi.stubGlobal('caches', undefined)
    expect(await takeSharedTicket()).toBeNull()
  })

  it('devuelve null, sin lanzar, si la caché falla', async () => {
    vi.stubGlobal('caches', { open: vi.fn(async () => Promise.reject(new Error('boom'))) })
    expect(await takeSharedTicket()).toBeNull()
  })
})

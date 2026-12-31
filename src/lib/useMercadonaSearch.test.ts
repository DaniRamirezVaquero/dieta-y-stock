import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { search } = vi.hoisted(() => ({ search: vi.fn() }))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: search }))

import { useMercadonaSearch } from './useMercadonaSearch'

const wait = (ms = 300) => act(() => vi.advanceTimersByTimeAsync(ms))
const found = (name: string) => ({ data: [{ id: name, name }], error: null })

beforeEach(() => {
  vi.useFakeTimers()
  search.mockReset()
  search.mockImplementation((query: string) => Promise.resolve(found(query)))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('useMercadonaSearch', () => {
  it('espera 300 ms y solo busca lo último escrito', async () => {
    const { result, rerender } = renderHook(({ query }) => useMercadonaSearch(query), { initialProps: { query: 'le' } })
    expect(result.current.status).toBe('searching')
    await wait(200)
    rerender({ query: 'leche' })
    await wait()

    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith('leche', 'food')
    expect(result.current).toEqual({ status: 'done', products: [{ id: 'leche', name: 'leche' }] })
  })

  it('pasa el ámbito: all para la lista, food por defecto', async () => {
    const { result } = renderHook(() => useMercadonaSearch('papel higiénico', true, 'all'))
    await wait()
    expect(search).toHaveBeenCalledWith('papel higiénico', 'all')
    expect(result.current.status).toBe('done')
  })

  it('descarta la respuesta de una consulta anterior', async () => {
    let answerOld: (value: unknown) => void = () => {}
    search.mockImplementationOnce(() => new Promise((resolve) => (answerOld = resolve)))
    const { result, rerender } = renderHook(({ query }) => useMercadonaSearch(query), { initialProps: { query: 'pan' } })
    await wait()
    rerender({ query: 'pavo' })
    await wait()
    await act(async () => answerOld(found('pan')))

    expect(result.current.products.map((product) => product.name)).toEqual(['pavo'])
  })

  it('con menos de 2 letras o desactivado no busca', async () => {
    const short = renderHook(() => useMercadonaSearch(' p '))
    const off = renderHook(() => useMercadonaSearch('pavo', false))
    await wait()

    expect(search).not.toHaveBeenCalled()
    expect(short.result.current).toEqual({ status: 'idle', products: [] })
    expect(off.result.current.status).toBe('idle')
  })

  it.each([
    ['devuelve un error', () => Promise.resolve({ data: null, error: { message: 'x' } })],
    ['lanza', () => Promise.reject(new Error('sin red'))],
  ])('si la búsqueda %s queda en error', async (_, answer) => {
    search.mockImplementation(answer)
    const { result } = renderHook(() => useMercadonaSearch('pavo'))
    await wait()

    expect(result.current).toEqual({ status: 'error', products: [] })
  })
})

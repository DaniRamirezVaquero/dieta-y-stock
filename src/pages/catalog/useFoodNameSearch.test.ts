import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import type { NamedFood } from './useHouseholdFoods'

const { search } = vi.hoisted(() => ({ search: vi.fn() }))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: search }))

import { useFoodNameSearch } from './useFoodNameSearch'

const product = (id: string, name: string): MercadonaProduct => ({
  id, name, packaging: 'Paquete', thumbnailUrl: null, sizeFormat: 'ud', unitSize: null, totalUnits: 24, unitName: 'ud',
  packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null,
})
const HUEVOS = product('1', 'Huevos grandes L')
const FOODS: NamedFood[] = [
  { id: 'f1', name: 'Huevos' },
  { id: 'f2', name: 'Huevos de codorniz' },
  { id: 'f3', name: 'Arroz' },
]

const ok = (data: MercadonaProduct[]) => ({ data, error: null })
const wait = (ms = 300) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  search.mockReset()
})
afterEach(() => vi.useRealTimers())

describe('useFoodNameSearch', () => {
  it('con menos de 2 caracteres o desactivado no busca', async () => {
    const { result, rerender } = renderHook(({ name, enabled }) => useFoodNameSearch(name, FOODS, { enabled }), {
      initialProps: { name: 'h', enabled: true },
    })
    await wait()
    expect(result.current).toMatchObject({ status: 'idle', empty: false, products: [] })
    rerender({ name: 'huevos', enabled: false })
    await wait()
    expect(result.current.status).toBe('idle')
    expect(search).not.toHaveBeenCalled()
  })

  it('espera el debounce y entrega alimentos propios al instante', async () => {
    search.mockResolvedValue(ok([HUEVOS]))
    const { result } = renderHook(() => useFoodNameSearch('Huevos', FOODS))
    expect(result.current.status).toBe('searching')
    expect(result.current.own.exact?.id).toBe('f1')
    expect(result.current.own.similar.map((f) => f.id)).toEqual(['f2'])
    await wait(299)
    expect(search).not.toHaveBeenCalled()
    await wait(1)
    expect(search).toHaveBeenCalledWith('Huevos', 'food')
    expect(result.current).toMatchObject({ status: 'done', query: 'Huevos', products: [HUEVOS], empty: false })
  })

  it('descarta la respuesta de una consulta vieja', async () => {
    let resolveOld: (value: ReturnType<typeof ok>) => void = () => {}
    search.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve }))
    search.mockResolvedValueOnce(ok([product('2', 'Arroz redondo')]))
    const { result, rerender } = renderHook(({ name }) => useFoodNameSearch(name, []), { initialProps: { name: 'huevos' } })
    await wait()
    rerender({ name: 'arroz' })
    expect(result.current.status).toBe('searching')
    await wait()
    await act(async () => resolveOld(ok([HUEVOS])))
    expect(result.current.products.map((p) => p.id)).toEqual(['2'])
  })

  it('al cambiar el texto vuelve a buscando sin enseñar lo anterior', async () => {
    search.mockResolvedValue(ok([HUEVOS]))
    const { result, rerender } = renderHook(({ name }) => useFoodNameSearch(name, []), { initialProps: { name: 'huevos' } })
    await wait()
    rerender({ name: 'huevos l' })
    expect(result.current).toMatchObject({ status: 'searching', products: [], empty: false })
  })

  it('empty solo cuando termina sin propios ni productos', async () => {
    search.mockResolvedValue(ok([]))
    const { result } = renderHook(() => useFoodNameSearch('zzz', FOODS))
    expect(result.current.empty).toBe(false)
    await wait()
    expect(result.current).toMatchObject({ status: 'done', empty: true })
  })

  it('no es empty si hay alimentos propios aunque Mercadona no devuelva nada', async () => {
    search.mockResolvedValue(ok([]))
    const { result } = renderHook(() => useFoodNameSearch('arroz', FOODS))
    await wait()
    expect(result.current).toMatchObject({ status: 'done', empty: false })
  })

  it('si Mercadona falla, status error, los propios siguen y empty se calcula sin Mercadona', async () => {
    search.mockResolvedValue({ data: null, error: 'fallo' })
    const { result, rerender } = renderHook(({ name }) => useFoodNameSearch(name, FOODS), { initialProps: { name: 'arroz' } })
    await wait()
    expect(result.current).toMatchObject({ status: 'error', empty: false })
    expect(result.current.own.exact?.id).toBe('f3')
    rerender({ name: 'zzz' })
    await wait()
    expect(result.current).toMatchObject({ status: 'error', empty: true })
  })

  it('excludeId deja fuera el alimento que se edita', async () => {
    search.mockResolvedValue(ok([]))
    const { result } = renderHook(() => useFoodNameSearch('arroz', FOODS, { excludeId: 'f3' }))
    await wait()
    expect(result.current.own.exact).toBeNull()
  })
})

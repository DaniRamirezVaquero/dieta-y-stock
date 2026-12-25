import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStockData } from '@/pages/stock/useStockData'
import { FRESH_MS, withDataCache } from './dataCache'
import { useBackgroundRefresh } from './useDataVersion'

const mocks = vi.hoisted(() => ({ fetchStock: vi.fn() }))
vi.mock('@/lib/stock', () => ({ fetchStock: mocks.fetchStock }))
vi.mock('@/lib/foods', () => ({ fetchFoods: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/dishes', () => ({ fetchDishes: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/foodPresence', () => ({ fetchFoodPresence: async () => ({ data: new Map(), error: null }) }))

const headers = { authorization: `Bearer x.${btoa(JSON.stringify({ sub: 'u1' }))}.y` }
const cached = withDataCache((async () => new Response('[]', { status: 200 })) as typeof fetch)
const URL_BASE = 'https://demo.supabase.co/rest/v1/'
const stock = (id: string) => ({ data: [{ id }], error: null })
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })
const comeBack = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')) })

describe('datos que se actualizan solos', () => {
  beforeEach(async () => {
    vi.useFakeTimers()
    await cached(`${URL_BASE}foods`, { headers })
    await vi.advanceTimersByTimeAsync(FRESH_MS)
  })
  afterEach(() => vi.useRealTimers())

  it('al volver a la lista de Stock se ve lo último sin esperar, y luego lo nuevo', async () => {
    mocks.fetchStock.mockResolvedValue(stock('viejo'))
    const first = renderHook(() => useStockData('h1', { live: true }))
    await flush()
    first.unmount()

    mocks.fetchStock.mockResolvedValue(stock('nuevo'))
    const second = renderHook(() => useStockData('h1', { live: true }))
    expect(second.result.current.data?.items[0].id).toBe('viejo')
    await flush()
    expect(second.result.current.data?.items[0].id).toBe('nuevo')
  })

  it('un formulario no empieza por lo recordado ni cambia al volver a la app', async () => {
    mocks.fetchStock.mockResolvedValue(stock('viejo'))
    renderHook(() => useStockData('h1', { live: true })).unmount()
    const form = renderHook(() => useStockData('h1'))
    expect(form.result.current.data).toBeNull()
    await flush()
    mocks.fetchStock.mockResolvedValue(stock('nuevo'))
    await comeBack()
    await flush()
    expect(form.result.current.data?.items[0].id).toBe('viejo')
  })

  it('una actualización por detrás no pisa lo que se está guardando', async () => {
    const seen: boolean[] = []
    let finish: () => void = () => {}
    renderHook(() =>
      useBackgroundRefresh((isCurrent) => {
        finish = () => seen.push(isCurrent())
      }),
    )
    await comeBack()
    finish()
    await cached(`${URL_BASE}rpc/add_stock`, { method: 'POST', headers })
    finish()
    expect(seen).toEqual([true, false])
  })
})

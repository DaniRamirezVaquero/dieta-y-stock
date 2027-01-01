import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc, fetchStock } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), fetchStock: vi.fn() }))
vi.mock('@/lib/stock', () => ({ fetchStock }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))

import { fetchFoodPresence, isPresent, markPresentIfStocked, setFoodPresence } from './foodPresence'

function queryChain(result: unknown) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {}
  for (const method of ['select', 'eq']) chain[method] = vi.fn(() => chain)
  Object.assign(chain, { then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) })
  return chain
}

beforeEach(() => {
  from.mockReset()
  rpc.mockReset()
  fetchStock.mockReset()
})

describe('markPresentIfStocked', () => {
  const stock = (...items: Array<[string, number]>) => ({
    data: items.map(([foodId, quantity]) => ({ foodId, quantity })),
    error: null,
  })

  it('apunta que hay si quedan envases de ese alimento', async () => {
    fetchStock.mockResolvedValue(stock(['f1', 500]))
    rpc.mockResolvedValue({ error: null })

    expect((await markPresentIfStocked('h1', 'f1')).error).toBeNull()

    expect(rpc).toHaveBeenCalledWith('set_food_presence', { hid: 'h1', food: 'f1', present: true })
  })

  it('sin envases con algo dentro no toca nada', async () => {
    fetchStock.mockResolvedValue(stock(['f1', 0], ['f2', 100]))

    expect((await markPresentIfStocked('h1', 'f1')).error).toBeNull()

    expect(rpc).not.toHaveBeenCalled()
  })

  it('si no puede leer el stock, lo dice', async () => {
    fetchStock.mockResolvedValue({ data: null, error: { message: 'boom' } })

    expect((await markPresentIfStocked('h1', 'f1')).error?.message).toBe('boom')
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('fetchFoodPresence', () => {
  it('devuelve un mapa por alimento, filtrado por casa', async () => {
    const chain = queryChain({
      data: [
        { food_id: 'f1', in_stock: true, list_week: '2026-11-09', want_qty: null, changed_at: '2026-11-09T10:00:00Z' },
        { food_id: 'f2', in_stock: false, list_week: null, want_qty: 2, changed_at: null },
      ],
      error: null,
    })
    from.mockReturnValue(chain)

    const { data } = await fetchFoodPresence('h1')

    expect(from).toHaveBeenCalledWith('food_presence')
    expect(chain.eq).toHaveBeenCalledWith('household_id', 'h1')
    expect(data?.get('f1')).toEqual({ foodId: 'f1', inStock: true, listWeek: '2026-11-09', wantQty: null, changedAt: '2026-11-09T10:00:00Z' })
    expect(data?.get('f2')?.wantQty).toBe(2)
    expect(isPresent(data!, 'f1')).toBe(true)
    expect(isPresent(data!, 'f2')).toBe(false)
    expect(isPresent(data!, 'otro')).toBe(false)
  })

  it('avisa si falla la carga', async () => {
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    expect((await fetchFoodPresence('h1')).error?.message).toBe('No se han podido cargar. Inténtalo de nuevo.')
  })
})

describe('setFoodPresence', () => {
  it('llama a la RPC sin semana cuando se marca a mano', async () => {
    rpc.mockResolvedValue({ error: null })
    expect((await setFoodPresence('h1', 'f1', false)).error).toBeNull()
    expect(rpc).toHaveBeenCalledWith('set_food_presence', { hid: 'h1', food: 'f1', present: false })
  })

  it('manda la semana de la lista', async () => {
    rpc.mockResolvedValue({ error: null })
    await setFoodPresence('h1', 'f1', true, '2026-11-09')
    expect(rpc).toHaveBeenCalledWith('set_food_presence', { hid: 'h1', food: 'f1', present: true, week: '2026-11-09' })
  })

  it('manda la fecha anterior al deshacer', async () => {
    rpc.mockResolvedValue({ error: null })
    await setFoodPresence('h1', 'f1', true, null, '2026-11-01T10:00:00Z')
    expect(rpc).toHaveBeenCalledWith('set_food_presence', { hid: 'h1', food: 'f1', present: true, since: '2026-11-01T10:00:00Z' })
  })

  it('traduce el error del servidor', async () => {
    rpc.mockResolvedValue({ error: { message: 'invalid_presence' } })
    expect((await setFoodPresence('h1', 'f1', true)).error?.message).toBe('No se ha podido marcar. Recarga e inténtalo de nuevo.')
  })
})

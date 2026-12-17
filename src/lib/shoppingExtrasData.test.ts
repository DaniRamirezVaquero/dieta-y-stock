import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addShoppingExtra, fetchShoppingExtras, removeShoppingExtras } from './shoppingExtrasData'

const mocks = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: mocks.from } }))

// Cadena de PostgREST que devuelve `result` al esperar el último eslabón.
function chain(result: unknown) {
  const calls: Array<[string, unknown[]]> = []
  const proxy: unknown = new Proxy(() => undefined, {
    get: (_target, prop) => {
      if (prop === 'then') return (resolve: (value: unknown) => void) => resolve(result)
      return (...args: unknown[]) => {
        calls.push([String(prop), args])
        return proxy
      }
    },
  })
  return { proxy, calls }
}

beforeEach(() => mocks.from.mockReset())

describe('fetchShoppingExtras', () => {
  it('pide lo de la casa hasta el último lunes y normaliza los gramos', async () => {
    const { proxy, calls } = chain({ data: [{ id: 'a', food_id: 'f', list_week: '2026-12-07', grams: '500.00' }, { id: 'b', food_id: 'g', list_week: '2026-12-07', grams: null }], error: null })
    mocks.from.mockReturnValue(proxy)
    const result = await fetchShoppingExtras('h1', '2026-12-14')
    expect(result.data).toEqual([
      { id: 'a', foodId: 'f', listWeek: '2026-12-07', grams: 500 },
      { id: 'b', foodId: 'g', listWeek: '2026-12-07', grams: null },
    ])
    expect(calls).toContainEqual(['lte', ['list_week', '2026-12-14']])
  })

  it('falla con un mensaje si la base falla', async () => {
    mocks.from.mockReturnValue(chain({ data: null, error: { message: 'x' } }).proxy)
    expect((await fetchShoppingExtras('h1', '2026-12-14')).error).not.toBeNull()
  })
})

describe('addShoppingExtra', () => {
  it('inserta con el lunes y los gramos (null = a ojo)', async () => {
    const { proxy, calls } = chain({ error: null })
    mocks.from.mockReturnValue(proxy)
    expect((await addShoppingExtra('h1', 'f', '2026-12-07', null)).error).toBeNull()
    expect(calls[0]).toEqual(['insert', [{ household_id: 'h1', food_id: 'f', list_week: '2026-12-07', grams: null }]])
  })

  it('devuelve el error de la base', async () => {
    mocks.from.mockReturnValue(chain({ error: { message: 'x', code: '42501' } }).proxy)
    expect((await addShoppingExtra('h1', 'f', '2026-12-07', 100)).error).not.toBeNull()
  })
})

describe('removeShoppingExtras', () => {
  it('borra los del alimento hasta esa semana', async () => {
    const { proxy, calls } = chain({ error: null })
    mocks.from.mockReturnValue(proxy)
    expect((await removeShoppingExtras('h1', 'f', '2026-12-14')).error).toBeNull()
    expect(calls).toContainEqual(['lte', ['list_week', '2026-12-14']])
    expect(calls).toContainEqual(['eq', ['food_id', 'f']])
  })

  it('devuelve el error de la base', async () => {
    mocks.from.mockReturnValue(chain({ error: { message: 'x' } }).proxy)
    expect((await removeShoppingExtras('h1', 'f', '2026-12-14')).error).not.toBeNull()
  })
})

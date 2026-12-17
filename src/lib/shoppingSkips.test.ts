import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addShoppingSkip, fetchShoppingSkips, removeShoppingSkip } from './shoppingSkips'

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

describe('fetchShoppingSkips', () => {
  it('pide los saltos de las semanas de compra de la lista', async () => {
    const { proxy, calls } = chain({ data: [{ food_id: 'f', list_week: '2026-12-14' }], error: null })
    mocks.from.mockReturnValue(proxy)
    const result = await fetchShoppingSkips('h1', ['2026-12-14', '2026-12-21'])
    expect(result.data).toEqual([{ foodId: 'f', listWeek: '2026-12-14' }])
    expect(calls).toContainEqual(['in', ['list_week', ['2026-12-14', '2026-12-21']]])
  })

  it('falla con un mensaje si la base falla', async () => {
    mocks.from.mockReturnValue(chain({ data: null, error: { message: 'x' } }).proxy)
    expect((await fetchShoppingSkips('h1', ['2026-12-14'])).error).not.toBeNull()
  })
})

describe('addShoppingSkip', () => {
  it('inserta el salto de la semana', async () => {
    const { proxy, calls } = chain({ error: null })
    mocks.from.mockReturnValue(proxy)
    expect((await addShoppingSkip('h1', 'f', '2026-12-14')).error).toBeNull()
    expect(calls).toContainEqual(['insert', [{ household_id: 'h1', food_id: 'f', list_week: '2026-12-14' }]])
  })

  it('repetirlo (clave duplicada) no es un error', async () => {
    mocks.from.mockReturnValue(chain({ error: { code: '23505', message: 'dup' } }).proxy)
    expect((await addShoppingSkip('h1', 'f', '2026-12-14')).error).toBeNull()
  })

  it('devuelve el error de cualquier otro fallo', async () => {
    mocks.from.mockReturnValue(chain({ error: { code: '42501', message: 'denied' } }).proxy)
    expect((await addShoppingSkip('h1', 'f', '2026-12-14')).error).not.toBeNull()
  })
})

describe('removeShoppingSkip', () => {
  it('borra solo el salto de esa semana', async () => {
    const { proxy, calls } = chain({ error: null })
    mocks.from.mockReturnValue(proxy)
    expect((await removeShoppingSkip('h1', 'f', '2026-12-14')).error).toBeNull()
    expect(calls).toContainEqual(['eq', ['list_week', '2026-12-14']])
    expect(calls).toContainEqual(['eq', ['food_id', 'f']])
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeProduct } from '@/test/productFixtures'
import { addFoodProduct, foodHasProduct, foodProducts, removeFoodProduct } from './foodProducts'

const mocks = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: mocks.from } }))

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

const preferred = makeProduct('p1', 'Pimiento asado A')
const other = makeProduct('p2', 'Pimiento asado B')

describe('foodProducts / foodHasProduct', () => {
  it('juntan el preferido y los que también sirven', () => {
    expect(foodProducts({ mercadonaProduct: preferred, extraProducts: [other] }).map((p) => p.id)).toEqual(['p1', 'p2'])
    expect(foodProducts({ mercadonaProduct: null })).toEqual([])
    expect(foodHasProduct({ mercadonaProduct: preferred, extraProducts: [other] }, 'p2')).toBe(true)
    expect(foodHasProduct({ mercadonaProduct: preferred }, 'p2')).toBe(false)
    expect(foodHasProduct(undefined, 'p1')).toBe(false)
  })
})

describe('addFoodProduct', () => {
  it('inserta el vínculo', async () => {
    const { proxy, calls } = chain({ error: null })
    mocks.from.mockReturnValue(proxy)
    expect((await addFoodProduct('h1', 'f1', 'p2')).error).toBeNull()
    expect(calls).toContainEqual(['insert', [{ household_id: 'h1', food_id: 'f1', product_id: 'p2' }]])
  })

  it('añadirlo dos veces vale como haberlo añadido', async () => {
    mocks.from.mockReturnValue(chain({ error: { code: '23505', message: 'dup' } }).proxy)
    expect((await addFoodProduct('h1', 'f1', 'p2')).error).toBeNull()
  })

  it('otro error falla con mensaje', async () => {
    mocks.from.mockReturnValue(chain({ error: { code: '42501', message: 'x' } }).proxy)
    expect((await addFoodProduct('h1', 'f1', 'p2')).error).not.toBeNull()
  })
})

describe('removeFoodProduct', () => {
  it('borra solo ese vínculo de ese alimento', async () => {
    const { proxy, calls } = chain({ error: null })
    mocks.from.mockReturnValue(proxy)
    expect((await removeFoodProduct('h1', 'f1', 'p2')).error).toBeNull()
    expect(calls).toContainEqual(['eq', ['food_id', 'f1']])
    expect(calls).toContainEqual(['eq', ['product_id', 'p2']])
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '@/lib/supabase'
import { fetchMarkedPurchases, markedByLine } from './markedPurchases'

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }))

function table(data: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'in', 'order']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ data, error: null }).then(resolve)
  return chain
}

const item = (id: string, createdAt: string, extra: object = {}) => ({
  id,
  food_id: 'f1',
  created_at: createdAt,
  pack_no: null,
  stock_movements: [
    { kind: 'purchase', delta: 500 },
    { kind: 'consume', delta: -500 },
  ],
  ...extra,
})

describe('fetchMarkedPurchases', () => {
  beforeEach(() => vi.mocked(supabase.from).mockReset())

  it('solo cuenta lo marcado esos días, aunque ya se haya gastado, y no lo de otro ticket ni los paquetes', async () => {
    const items = [
      item('a', '2026-10-24T11:00:00Z'),
      item('ticket', '2026-10-24T10:00:00Z'),
      item('antes', '2026-10-20T11:00:00Z'),
      item('paquete', '2026-10-24T12:00:00Z', { pack_no: 1 }),
    ]
    vi.mocked(supabase.from).mockImplementation(
      (name) => table(String(name) === 'receipts' ? [{ created_at: '2026-10-24T10:00:00Z' }] : items) as never,
    )

    const { data } = await fetchMarkedPurchases('h1', '2026-10-24')

    expect(data).toEqual([{ itemId: 'a', foodId: 'f1', grams: 500 }])
  })
})

describe('markedByLine', () => {
  it('lo marcado de un alimento va solo a su primera línea', () => {
    const marked = [
      { itemId: 'a', foodId: 'f1', grams: 500 },
      { itemId: 'b', foodId: 'f1', grams: 100 },
    ]

    const result = markedByLine(marked, [
      { key: 'x', foodId: 'f1' },
      { key: 'y', foodId: 'f1' },
      { key: 'z', foodId: 'f2' },
    ])

    expect([...result]).toEqual([['x', { ids: ['a', 'b'], grams: 600 }]])
  })
})

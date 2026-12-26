import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchStock } from '@/lib/stock'
import { dishStockCascade, foodStockCascade } from './foodStockCascade'

vi.mock('@/lib/stock', () => ({ fetchStock: vi.fn() }))

const item = (foodId: string, quantity: number) => ({ foodId, quantity }) as never
const stock = (...items: never[]) => vi.mocked(fetchStock).mockResolvedValue({ data: items, error: null })

describe('foodStockCascade', () => {
  beforeEach(() => vi.clearAllMocks())

  it('cuenta los envases y los gramos que se borrarían', async () => {
    stock(item('f1', 500), item('f1', 300), item('f2', 100), item('f1', 0))

    expect(await foodStockCascade('h1', 'f1')).toEqual({
      warning: 'También se borran 2 envases (800 g) del stock y su historial.',
      confirmLabel: 'Borrar alimento y stock',
    })
  })

  it('sin envases no avisa', async () => {
    stock(item('f2', 100))

    expect(await foodStockCascade('h1', 'f1')).toBeNull()
  })

  it('si no puede mirar el stock, avisa igualmente', async () => {
    vi.mocked(fetchStock).mockResolvedValue({ data: null, error: { message: 'x' } } as never)

    expect((await foodStockCascade('h1', 'f1'))?.warning).toMatch(/también se borran/)
  })
})

describe('dishStockCascade', () => {
  it('cuenta las raciones guardadas que se borrarían', async () => {
    stock({ dishId: 'd1', quantity: 3 } as never, { dishId: 'd1', quantity: 1 } as never, { dishId: 'd2', quantity: 2 } as never)

    expect(await dishStockCascade('h1', 'd1')).toEqual({
      warning: 'También se borran 4 raciones del stock y su historial.',
      confirmLabel: 'Borrar plato y stock',
    })
    expect(await dishStockCascade('h1', 'd3')).toBeNull()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StockItem } from '@/lib/stock'
import { moveWithUndo } from './moveRequest'

const mocks = vi.hoisted(() => ({ moveStockPart: vi.fn(), keepStockScraps: vi.fn() }))
vi.mock('@/lib/stock', () => ({ moveStockPart: mocks.moveStockPart, moveStock: vi.fn(), moveStockRefrozen: vi.fn(), clearStockThawed: vi.fn() }))
vi.mock('@/lib/stockScraps', () => ({ keepStockScraps: mocks.keepStockScraps }))

const item: StockItem = { id: 's', foodId: 'f', dishId: null, location: 'freezer', openedOn: null, listWeek: null, createdAt: '2026-01-01', quantity: 360 }

const move = async (keep: boolean) => {
  let result: unknown
  const finish = vi.fn(async (_key: string, _done: unknown, action: () => Promise<{ error: unknown }>) => {
    result = await action()
    return true
  })
  moveWithUndo(finish, { householdId: 'h', items: [item], food: undefined, name: 'Pollo', to: 'fridge', options: { grams: 300, ...(keep ? { keep } : {}) } })
  await vi.waitFor(() => expect(result).toBeDefined())
  return result
}

describe('moveWithUndo y los restos (issue 420)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.moveStockPart.mockResolvedValue({ data: 's2', error: null })
    mocks.keepStockScraps.mockResolvedValue({ data: null, error: { message: 'x' } })
  })

  it('«Dejar» recuerda el envase que se queda, y que falle no estropea el movimiento', async () => {
    expect(await move(true)).toEqual({ data: null, error: null })
    expect(mocks.keepStockScraps).toHaveBeenCalledWith('h', ['s'])
  })

  it('sin contestar, o si el movimiento falla, no recuerda nada', async () => {
    await move(false)
    mocks.moveStockPart.mockResolvedValue({ data: null, error: { message: 'no' } })
    await move(true)
    expect(mocks.keepStockScraps).not.toHaveBeenCalled()
  })
})

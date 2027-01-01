import { beforeEach, describe, expect, it, vi } from 'vitest'
import { moveStock, moveStockPart } from '@/lib/stock'
import type { ThawReminder } from '@/lib/thawReminders'
import { thawAmountFor } from './thawAmount'
import { canMoveDirectly, moveThawReminder } from './thawMove'

vi.mock('@/lib/stockScraps', () => ({ keepStockScraps: vi.fn() }))
vi.mock('@/lib/stock', () => ({ moveStock: vi.fn(), moveStockPart: vi.fn() }))

const item = (id: string, quantity: number) => ({ id, quantity, openedOn: null }) as ThawReminder['freezerItems'][number]
const reminder = (extra: Partial<ThawReminder>): ThawReminder => ({
  kind: 'food',
  id: 'f1',
  name: 'Pollo',
  date: '2026-12-25',
  meal: 'lunch',
  freezerItems: [item('a', 500)],
  missingGrams: null,
  pack: null,
  cuts: [],
  packs: [],
  ...extra,
})

beforeEach(() => {
  vi.mocked(moveStock).mockResolvedValue({ data: null, error: null })
  vi.mocked(moveStockPart).mockResolvedValue({ data: 'n', error: null })
  vi.mocked(moveStock).mockClear()
  vi.mocked(moveStockPart).mockClear()
})

describe('pasar a la nevera lo del aviso', () => {
  it('con paquetes numerados pasa justo esos', async () => {
    const packs = [{ itemId: 'p1', no: 1, grams: 200, cut: null }]
    expect((await moveThawReminder('h', reminder({ packs }))).ok).toBe(true)
    expect(moveStock).toHaveBeenCalledWith('h', 'p1', 'fridge')
  })

  it('con cantidad conocida parte lo justo', async () => {
    expect((await moveThawReminder('h', reminder({ missingGrams: 200 }))).ok).toBe(true)
    expect(moveStockPart).toHaveBeenCalledWith('h', 'a', 200, 'fridge')
  })

  it('sin cantidad y con varios envases no decide por nadie', async () => {
    const several = reminder({ freezerItems: [item('a', 1), item('b', 1)] })
    expect(canMoveDirectly(several)).toBe(false)
    await moveThawReminder('h', several)
    expect(moveStock).not.toHaveBeenCalled()
  })

  it('avisa si el movimiento falla', async () => {
    vi.mocked(moveStock).mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await moveThawReminder('h', reminder({}))).ok).toBe(false)
  })
})

describe('lo que pesa congelado lo que se saca (mejora 88)', () => {
  const lot = (id: string, quantity: number, refrozen?: boolean) => ({ ...item(id, quantity), createdAt: id, refrozen })

  it('de un paquete recongelado, lo mismo que útil', () => {
    const amount = thawAmountFor(reminder({ missingGrams: 100, thawYield: 0.8, freezerItems: [lot('a', 100, true)] }))
    expect(amount?.frozenGrams).toBe(100)
  })

  it('de un paquete nuevo, según el rendimiento del alimento', () => {
    const amount = thawAmountFor(reminder({ missingGrams: 100, thawYield: 0.8, freezerItems: [lot('a', 100)] }))
    expect(amount?.frozenGrams).toBe(125)
  })
})

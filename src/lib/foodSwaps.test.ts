import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))

import { fetchFoodSwaps, joinFoodGroup, leaveFoodGroup, saveFoodSwap, SWAP_SAVE_FAILED } from './foodSwaps'

describe('datos', () => {
  beforeEach(() => {
    from.mockReset()
    rpc.mockReset()
  })

  it('lee las sustituciones de la casa', async () => {
    const eq = vi.fn().mockResolvedValue({ data: [{ food_id: 'a', use_food_id: 'b', accepted: true, rejected_grams: 0 }], error: null })
    from.mockReturnValue({ select: () => ({ eq }) })
    expect((await fetchFoodSwaps('h1')).data).toEqual([{ foodId: 'a', useFoodId: 'b', accepted: true, rejectedGrams: 0 }])
    eq.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await fetchFoodSwaps('h1')).error).not.toBeNull()
  })

  it('guarda con las RPC', async () => {
    rpc.mockResolvedValue({ error: null })
    await saveFoodSwap('h1', 'a', 'b', false, 40)
    expect(rpc).toHaveBeenLastCalledWith('set_food_swap', { hid: 'h1', food: 'a', use_food: 'b', accept: false, grams: 40 })
    await joinFoodGroup('h1', 'a', 'b')
    expect(rpc).toHaveBeenLastCalledWith('join_food_group', { hid: 'h1', food: 'a', other: 'b' })
    await leaveFoodGroup('h1', 'a')
    expect(rpc).toHaveBeenLastCalledWith('leave_food_group', { hid: 'h1', food: 'a' })
    rpc.mockResolvedValue({ error: { message: 'x' } })
    expect((await leaveFoodGroup('h1', 'a')).error?.message).toBe(SWAP_SAVE_FAILED)
  })
})

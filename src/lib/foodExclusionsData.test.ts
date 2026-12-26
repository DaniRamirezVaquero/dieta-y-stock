import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ from: vi.fn(), changed: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: mocks.from } }))
vi.mock('@/lib/scheduleSignal', () => ({ markPlanChanged: mocks.changed }))

import { deleteFoodExclusion, EXCLUSION_SAVE_FAILED, fetchFoodExclusions, saveFoodExclusion } from './foodExclusionsData'

const chain = (result: unknown) => {
  const query: Record<string, unknown> = {}
  for (const name of ['select', 'eq', 'order', 'delete']) query[name] = vi.fn(() => query)
  query.upsert = vi.fn(async () => result)
  query.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return query
}

describe('foodExclusionsData', () => {
  beforeEach(() => {
    mocks.from.mockReset()
    mocks.changed.mockReset()
  })

  it('lee las de la casa', async () => {
    mocks.from.mockReturnValue(chain({ data: [{ user_id: 'u', food_id: 'f', substitute_food_id: null }], error: null }))
    expect((await fetchFoodExclusions('h')).data).toEqual([{ userId: 'u', foodId: 'f', substituteFoodId: null }])
  })

  it('un fallo al leer es un error, nunca una lista vacía', async () => {
    mocks.from.mockReturnValue(chain({ data: null, error: { message: 'x' } }))
    expect((await fetchFoodExclusions('h')).error).not.toBeNull()
  })

  it('guardar y quitar avisan de que cambia el plan', async () => {
    const query = chain({ error: null })
    mocks.from.mockReturnValue(query)
    await saveFoodExclusion('h', { userId: 'u', foodId: 'f', substituteFoodId: 's' })
    expect(query.upsert).toHaveBeenCalledWith(
      { household_id: 'h', user_id: 'u', food_id: 'f', substitute_food_id: 's' },
      { onConflict: 'household_id,user_id,food_id' },
    )
    await deleteFoodExclusion('h', 'u', 'f')
    expect(mocks.changed).toHaveBeenCalledTimes(2)
  })

  it('si no se guarda, lo dice y no avisa', async () => {
    mocks.from.mockReturnValue(chain({ error: { message: 'x' } }))
    expect((await saveFoodExclusion('h', { userId: 'u', foodId: 'f', substituteFoodId: null })).error?.message).toBe(EXCLUSION_SAVE_FAILED)
    expect(mocks.changed).not.toHaveBeenCalled()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ needs: vi.fn(), defaults: vi.fn(), kcal: vi.fn(), fresh: vi.fn() }))
vi.mock('@/lib/mealNeedsSync', () => ({ syncMealNeeds: mocks.needs }))
vi.mock('@/lib/mealDefaultsSync', () => ({ syncMealDefaults: mocks.defaults }))
vi.mock('@/lib/kcalProposalSync', () => ({ syncKcalProposal: mocks.kcal }))
vi.mock('@/lib/dataCache', () => ({ requireFreshData: mocks.fresh, clearDataCache: vi.fn() }))

import { syncBackground } from './backgroundSync'

const ok = { data: null, error: null }

describe('syncBackground', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.needs.mockResolvedValue(ok)
    mocks.defaults.mockResolvedValue(ok)
    mocks.kcal.mockResolvedValue(ok)
  })

  it('exige datos frescos una vez y lanza las tres', async () => {
    expect((await syncBackground('h1', '2026-12-25')).error).toBeNull()
    expect(mocks.fresh).toHaveBeenCalledTimes(1)
    for (const sync of [mocks.needs, mocks.defaults, mocks.kcal]) expect(sync).toHaveBeenCalledWith('h1', '2026-12-25')
  })

  it('si una falla, las otras acaban y se devuelve el fallo para reintentar', async () => {
    mocks.needs.mockRejectedValue(new Error('red'))
    expect((await syncBackground('h1', '2026-12-25')).error).not.toBeNull()
    expect(mocks.defaults).toHaveBeenCalledTimes(1)
    expect(mocks.kcal).toHaveBeenCalledTimes(1)
  })
})

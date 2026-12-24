import { beforeEach, describe, expect, it, vi } from 'vitest'
import { syncKcalProposal } from './kcalProposalSync'

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  upsert: vi.fn(),
  remove: vi.fn(),
  profiles: vi.fn(),
  precheck: vi.fn(),
  build: vi.fn(),
  range: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: mocks.session },
    from: () => ({
      upsert: mocks.upsert,
      delete: () => ({ eq: () => ({ eq: mocks.remove }) }),
    }),
  },
}))
vi.mock('@/lib/profiles', () => ({ fetchProfiles: mocks.profiles, fetchMeasurements: async () => ({ data: [] }) }))
vi.mock('@/lib/activity', () => ({ ACTIVITY_LOAD_DAYS: 30, fetchDailyActivity: async () => ({ data: [] }) }))
vi.mock('@/lib/targetPeriods', () => ({ fetchTargetPeriods: async () => ({ data: [] }) }))
vi.mock('@/lib/targets', () => ({ targetFor: () => ({ status: 'ready' }) }))
vi.mock('@/lib/kcalProposal', () => ({ proposalPrecheck: mocks.precheck, buildKcalProposal: mocks.build }))
vi.mock('@/lib/foodProgressData', () => ({ loadFoodRange: mocks.range }))
vi.mock('@/lib/foodProgress', () => ({ buildFoodReport: () => ({ days: [] }) }))
vi.mock('@/lib/progressView', () => ({ buildProgressView: () => ({ verdict: { kind: 'other' } }) }))

const sync = () => syncKcalProposal('casa', '2026-12-24')

beforeEach(() => {
  vi.resetAllMocks()
  mocks.session.mockResolvedValue({ data: { session: { user: { id: 'yo' } } } })
  mocks.profiles.mockResolvedValue({ data: [{ userId: 'yo' }] })
  mocks.precheck.mockReturnValue(null)
  mocks.range.mockResolvedValue({ data: {} })
  mocks.upsert.mockResolvedValue({ error: null })
  mocks.remove.mockResolvedValue({ error: null })
})

describe('syncKcalProposal', () => {
  it('apunta la propuesta pendiente sin pisar su fecha', async () => {
    mocks.build.mockReturnValue({ kind: 'ready' })
    expect((await sync()).error).toBeNull()
    expect(mocks.upsert).toHaveBeenCalledWith(
      { household_id: 'casa', user_id: 'yo', proposed_on: '2026-12-24' },
      { onConflict: 'household_id,user_id', ignoreDuplicates: true },
    )
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('la retira si el objetivo encaja', async () => {
    mocks.build.mockReturnValue({ kind: 'fits' })
    await sync()
    expect(mocks.remove).toHaveBeenCalled()
    expect(mocks.upsert).not.toHaveBeenCalled()
  })

  it('no carga las comidas si ya se sabe que no toca', async () => {
    mocks.precheck.mockReturnValue({ kind: 'parked' })
    await sync()
    expect(mocks.range).not.toHaveBeenCalled()
    expect(mocks.remove).toHaveBeenCalled()
  })

  it('no toca nada si algo no carga o no hay sesión', async () => {
    mocks.range.mockResolvedValue({ data: null })
    expect((await sync()).error).not.toBeNull()
    mocks.profiles.mockResolvedValue({ data: null })
    expect((await sync()).error).not.toBeNull()
    mocks.session.mockResolvedValue({ data: { session: null } })
    expect((await sync()).error).not.toBeNull()
    expect(mocks.upsert).not.toHaveBeenCalled()
    expect(mocks.remove).not.toHaveBeenCalled()
  })
})

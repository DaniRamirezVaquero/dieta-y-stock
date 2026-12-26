import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetchMembers: vi.fn(),
  fetchProfiles: vi.fn(),
  fetchMeasurements: vi.fn(),
  fetchDailyActivity: vi.fn(),
  fetchDiets: vi.fn(),
  fetchDiet: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
  fetchPlanRecords: vi.fn(),
  fetchStock: vi.fn(),
  fetchFoodPresence: vi.fn(),
  fetchMealConfirmations: vi.fn(),
  fetchMealAdditions: vi.fn(),
  fetchExtraMeals: vi.fn(),
}))

vi.mock('@/lib/foodExclusionsData', () => ({ fetchFoodExclusions: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/compensationData', () => ({
  fetchCompensations: vi.fn(async () => ({ data: { records: [], lightenings: [] }, error: null })),
  fetchLightDinnerIds: vi.fn(async () => ({ data: [], error: null })),
}))
vi.mock('@/lib/foodSwaps', () => ({ fetchFoodSwaps: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/targetPeriods', async (original) => ({
  ...(await original<object>()),
  fetchTargetPeriods: async () => ({ data: [], error: null }),
}))
vi.mock('@/lib/activity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/activity')>()),
  fetchDailyActivity: mocks.fetchDailyActivity,
}))
vi.mock('@/lib/household', () => ({ fetchMembers: mocks.fetchMembers }))
vi.mock('@/lib/profiles', () => ({
  fetchProfiles: mocks.fetchProfiles,
  fetchMeasurements: mocks.fetchMeasurements,
  fetchHouseholdMealTimes: async () => ({ data: new Map(), error: null }),
}))
vi.mock('@/lib/diets', () => ({ fetchDiets: mocks.fetchDiets, fetchDiet: mocks.fetchDiet }))
vi.mock('@/lib/foods', () => ({ fetchFoods: mocks.fetchFoods }))
vi.mock('@/lib/dishes', () => ({ fetchDishes: mocks.fetchDishes }))
vi.mock('@/lib/plan', () => ({ fetchPlanRecords: mocks.fetchPlanRecords }))
vi.mock('@/lib/stock', () => ({ fetchStock: mocks.fetchStock }))
vi.mock('@/lib/foodPresence', () => ({ fetchFoodPresence: mocks.fetchFoodPresence }))
vi.mock('@/lib/mealLogs', () => ({ fetchMealConfirmations: mocks.fetchMealConfirmations }))
vi.mock('@/lib/mealAdditions', () => ({ fetchMealAdditions: mocks.fetchMealAdditions }))
vi.mock('@/lib/extraMealsApi', () => ({ fetchExtraMeals: mocks.fetchExtraMeals }))

import { DAY_LOAD_FAILED, fetchDayData } from './today'

const ok = <T,>(data: T) => ({ data, error: null })
const summary = (id: string, startsOn: string) => ({ id, name: id, startsOn, firstMeal: 'breakfast', rotationWeeks: 1, weekShifts: [] })

describe('fetchDayData', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchMembers.mockResolvedValue(ok([{ userId: 'u1' }]))
    mocks.fetchProfiles.mockResolvedValue(ok([]))
    mocks.fetchMeasurements.mockResolvedValue(ok([]))
    mocks.fetchDailyActivity.mockResolvedValue(ok([]))
    mocks.fetchDiets.mockResolvedValue(ok([summary('d1', '2026-10-26')]))
    mocks.fetchFoods.mockResolvedValue(ok([]))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.fetchPlanRecords.mockResolvedValue(ok({ choices: [], away: [], batches: [] }))
    mocks.fetchStock.mockResolvedValue(ok([]))
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map()))
    mocks.fetchMealConfirmations.mockResolvedValue(ok([]))
    mocks.fetchMealAdditions.mockResolvedValue(ok([]))
    mocks.fetchExtraMeals.mockResolvedValue(ok([]))
    mocks.fetchDiet.mockImplementation(async (id: string) => ok({ ...summary(id, '2026-10-26'), slots: [] }))
  })

  it('reúne la casa, los catálogos y el detalle de la dieta vigente', async () => {
    const { data, error } = await fetchDayData('h1', '2026-11-03')

    expect(error).toBeNull()
    expect(data?.members).toEqual([{ userId: 'u1' }])
    expect([...(data?.dietsById.keys() ?? [])]).toEqual(['d1'])
    expect(mocks.fetchDiet).toHaveBeenCalledTimes(1)
    expect(mocks.fetchMeasurements).toHaveBeenCalledWith('h1')
  })

  it('lleva el horario de la casa; sin él, un mapa vacío (horas por defecto)', async () => {
    expect((await fetchDayData('h1', '2026-11-03')).data?.mealTimes).toEqual(new Map())
  })

  it('trae lo planificado de la semana del día (desde su lunes)', async () => {
    const plan = { choices: [{ date: '2026-11-04', meal: 'lunch', optionId: 'o2' }], away: [], batches: [] }
    mocks.fetchPlanRecords.mockResolvedValue(ok(plan))
    const { data } = await fetchDayData('h1', '2026-11-04')
    expect(mocks.fetchPlanRecords).toHaveBeenCalledWith('h1', '2026-11-02')
    expect(data?.plan).toEqual(plan)
  })

  it('trae el stock de la casa', async () => {
    const stock = [{ id: 's1', foodId: 'f1', dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '', quantity: 200 }]
    mocks.fetchStock.mockResolvedValue(ok(stock))
    const { data } = await fetchDayData('h1', '2026-11-03')
    expect(mocks.fetchStock).toHaveBeenCalledWith('h1')
    expect(data?.stock).toEqual(stock)
  })

  it('trae las comidas confirmadas del día', async () => {
    const confirmations = [{ date: '2026-11-03', meal: 'lunch', missing: [], logs: [] }]
    mocks.fetchMealConfirmations.mockResolvedValue(ok(confirmations))
    const { data } = await fetchDayData('h1', '2026-11-03')
    expect(mocks.fetchMealConfirmations).toHaveBeenCalledWith('h1', '2026-11-03', '2026-11-03')
    expect(data?.confirmations).toEqual(confirmations)
  })

  it('trae las comidas puntuales del día, y si fallan el día carga igual', async () => {
    const extras = [{ id: 'e1', date: '2026-11-03', time: '17:00', name: null, away: false, createdBy: 'u1', people: [] }]
    mocks.fetchExtraMeals.mockResolvedValue(ok(extras))
    const loaded = await fetchDayData('h1', '2026-11-03')
    expect(mocks.fetchExtraMeals).toHaveBeenCalledWith('h1', '2026-11-03', '2026-11-03')
    expect(loaded.data?.extraMeals).toEqual(extras)

    mocks.fetchExtraMeals.mockResolvedValue({ data: null, error: { message: 'x' } })
    const failed = await fetchDayData('h1', '2026-11-03')
    expect(failed.error).toBeNull()
    expect(failed.data?.extraMeals).toEqual([])
  })

  it('trae lo añadido a las comidas del día, y si falla el día carga igual', async () => {
    const additions = [{ id: 'a1', date: '2026-11-03', meal: 'snack', userId: 'u1', foodId: 'f1', grams: 30, kind: 'shake' }]
    mocks.fetchMealAdditions.mockResolvedValue(ok(additions))
    const loaded = await fetchDayData('h1', '2026-11-03')
    expect(mocks.fetchMealAdditions).toHaveBeenCalledWith('h1', '2026-11-03', '2026-11-03')
    expect(loaded.data?.additions).toEqual(additions)

    mocks.fetchMealAdditions.mockResolvedValue({ data: null, error: { message: 'boom' } })
    const failed = await fetchDayData('h1', '2026-11-03')
    expect(failed.error).toBeNull()
    expect(failed.data?.additions).toEqual([])
  })

  it('el día de cambio de dieta carga las dos', async () => {
    mocks.fetchDiets.mockResolvedValue(ok([summary('d1', '2026-10-26'), { ...summary('d2', '2026-11-03'), firstMeal: 'dinner' }]))
    const { data } = await fetchDayData('h1', '2026-11-03')
    expect([...(data?.dietsById.keys() ?? [])].sort()).toEqual(['d1', 'd2'])
  })

  it('si falla el stock el día carga igual, sin avisos', async () => {
    mocks.fetchStock.mockResolvedValue({ data: null, error: { message: 'boom' } })
    const result = await fetchDayData('h1', '2026-11-03')
    expect(result.error).toBeNull()
    expect(result.data?.stock).toEqual([])
  })

  it('trae el «hay / no hay» de lo a ojo, y si falla el día carga igual', async () => {
    const presence = new Map([['f1', { foodId: 'f1', inStock: true, listWeek: null }]])
    mocks.fetchFoodPresence.mockResolvedValue(ok(presence))
    expect((await fetchDayData('h1', '2026-11-03')).data?.presence).toEqual(presence)

    mocks.fetchFoodPresence.mockResolvedValue({ data: null, error: { message: 'boom' } })
    const failed = await fetchDayData('h1', '2026-11-03')
    expect(failed.error).toBeNull()
    expect(failed.data?.presence).toEqual(new Map())
  })

  it.each(['fetchMembers', 'fetchProfiles', 'fetchMeasurements', 'fetchDiets', 'fetchFoods', 'fetchDishes', 'fetchPlanRecords', 'fetchMealConfirmations'])(
    'si falla %s devuelve el error de carga',
    async (name) => {
      mocks[name as keyof typeof mocks].mockResolvedValue({ data: null, error: { message: 'boom' } })
      const result = await fetchDayData('h1', '2026-11-03')
      expect(result.error?.message).toBe(DAY_LOAD_FAILED)
    },
  )

  it('si falla el detalle de una dieta devuelve el error de carga', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: null, error: { message: 'boom' } })
    expect((await fetchDayData('h1', '2026-11-03')).error?.message).toBe(DAY_LOAD_FAILED)
  })

  it('una dieta borrada entre medias se omite', async () => {
    mocks.fetchDiet.mockResolvedValue(ok(null))
    const { data, error } = await fetchDayData('h1', '2026-11-03')
    expect(error).toBeNull()
    expect(data?.dietsById.size).toBe(0)
  })
})

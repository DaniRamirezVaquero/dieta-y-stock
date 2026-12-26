import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dayData } from '@/test/dayData'
import { standardDiet } from '@/test/dayFixtures'

const mocks = vi.hoisted(() => ({
  fetchMembers: vi.fn(),
  fetchProfiles: vi.fn(),
  fetchMeasurements: vi.fn(),
  fetchDailyActivity: vi.fn(),
  fetchDiets: vi.fn(),
  fetchDiet: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
  fetchPlanRange: vi.fn(),
  fetchStock: vi.fn(),
  fetchListPurchases: vi.fn(),
  fetchFoodPresence: vi.fn(),
  fetchShoppingExtras: vi.fn(),
  fetchShoppingSkips: vi.fn(),
  fetchMealConfirmations: vi.fn(),
  fetchMealAdditions: vi.fn(),
  fetchExtraMeals: vi.fn(),
}))
vi.mock('@/lib/foodExclusionsData', () => ({ fetchFoodExclusions: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/compensationData', () => ({
  fetchCompensations: vi.fn(async () => ({ data: { records: [], lightenings: [] }, error: null })),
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
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  fetchDiets: mocks.fetchDiets,
  fetchDiet: mocks.fetchDiet,
}))
vi.mock('@/lib/foods', () => ({ fetchFoods: mocks.fetchFoods }))
vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDishes: mocks.fetchDishes,
}))
vi.mock('@/lib/plan', () => ({ fetchPlanRange: mocks.fetchPlanRange }))
vi.mock('@/lib/stock', () => ({ fetchStock: mocks.fetchStock, fetchListPurchases: mocks.fetchListPurchases }))
vi.mock('@/lib/shoppingExtrasData', () => ({ fetchShoppingExtras: mocks.fetchShoppingExtras }))
vi.mock('@/lib/shoppingSkips', () => ({ fetchShoppingSkips: mocks.fetchShoppingSkips }))
vi.mock('@/lib/foodPresence', () => ({ fetchFoodPresence: mocks.fetchFoodPresence }))
vi.mock('@/lib/mealLogs', () => ({ fetchMealConfirmations: mocks.fetchMealConfirmations }))
vi.mock('@/lib/mealAdditions', () => ({ fetchMealAdditions: mocks.fetchMealAdditions }))
vi.mock('@/lib/extraMealsApi', () => ({ fetchExtraMeals: mocks.fetchExtraMeals }))

import { loadShoppingStatic, loadShoppingStock } from './shoppingWeek'

const MONDAY = '2026-11-02'
const ok = (data: unknown) => ({ data, error: null })
const fail = { data: null, error: { message: 'x' } }

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
  mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null })
  mocks.fetchFoodPresence.mockResolvedValue({ data: new Map(), error: null })
  mocks.fetchShoppingExtras.mockResolvedValue({ data: [], error: null })
  mocks.fetchShoppingSkips.mockResolvedValue({ data: [], error: null })
  const data = dayData()
  const diet = standardDiet()
  mocks.fetchMembers.mockResolvedValue(ok(data.members))
  mocks.fetchProfiles.mockResolvedValue(ok(data.profiles))
  mocks.fetchMeasurements.mockResolvedValue(ok(data.measurements))
  mocks.fetchDiets.mockResolvedValue(ok(data.diets))
  mocks.fetchDiet.mockResolvedValue(ok(diet))
  mocks.fetchFoods.mockResolvedValue(ok(data.foods))
  mocks.fetchDishes.mockResolvedValue(ok(data.dishes))
  mocks.fetchPlanRange.mockResolvedValue(ok(data.plan))
  mocks.fetchStock.mockResolvedValue(ok([]))
  mocks.fetchListPurchases.mockResolvedValue(ok([]))
  mocks.fetchMealConfirmations.mockResolvedValue(ok([]))
  mocks.fetchMealAdditions.mockResolvedValue(ok([]))
  mocks.fetchExtraMeals.mockResolvedValue(ok([]))
})

describe('loadShoppingStatic', () => {
  it('construye la vista de cada día de la lista', async () => {
    const result = await loadShoppingStatic('h1', MONDAY, '2026-11-05', 'week')
    expect(result.data?.range.dates).toHaveLength(4)
    expect(result.data?.views.map((item) => item.date)).toEqual(result.data?.range.dates)
    expect(mocks.fetchPlanRange).toHaveBeenCalledWith('h1', MONDAY, '2026-11-15')
    expect(result.data?.views[0].view.menu.length).toBeGreaterThan(0)
    expect(result.data?.after?.map((item) => item.date)).toHaveLength(7)
    expect(result.data?.before).toEqual([])
    expect(mocks.fetchDiet).toHaveBeenCalledTimes(1)
  })

  it('una semana futura mira también lo que se comerá hasta ella', async () => {
    const result = await loadShoppingStatic('h1', MONDAY, '2026-10-29', 'week')
    expect(result.data?.before?.map((item) => item.date)).toEqual(['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01'])
    expect(mocks.fetchPlanRange).toHaveBeenCalledWith('h1', '2026-10-26', '2026-11-15')
  })

  it('cada día lleva lo que ya está apuntado hoy, para no volver a pedirlo', async () => {
    const confirmation = { date: '2026-11-05', meal: 'lunch', missing: [], logs: [] }
    mocks.fetchMealConfirmations.mockResolvedValue(ok([confirmation]))
    const result = await loadShoppingStatic('h1', MONDAY, '2026-11-05', 'week')
    expect(mocks.fetchMealConfirmations).toHaveBeenCalledWith('h1', '2026-11-05', '2026-11-05')
    expect(result.data?.views[0].view.confirmations).toEqual([confirmation])
  })

  it('cada día lleva lo añadido: un batido movido decide qué comida sustituye', async () => {
    const moved = { id: 'a1', date: '2026-11-06', meal: 'snack', userId: 'u1', foodId: 'f-whey', grams: 30, kind: 'shake' }
    mocks.fetchMealAdditions.mockResolvedValue(ok([moved]))
    const result = await loadShoppingStatic('h1', MONDAY, '2026-11-05', 'week')
    expect(mocks.fetchMealAdditions).toHaveBeenCalledWith('h1', '2026-11-05', '2026-11-15')
    expect(result.data?.views[1].view.people[0].additions).toEqual([moved])
  })

  it('cada día lleva sus comidas puntuales; si no se leen, la lista sale con el plan', async () => {
    const extra = { id: 'e1', date: '2026-11-06', time: '17:00', name: null, away: false, createdBy: 'u1', people: [] }
    mocks.fetchExtraMeals.mockResolvedValue(ok([extra]))
    const result = await loadShoppingStatic('h1', MONDAY, '2026-11-05', 'week')
    expect(mocks.fetchExtraMeals).toHaveBeenCalledWith('h1', '2026-11-05', '2026-11-15')
    expect(result.data?.views[1].view.extraMeals).toEqual([extra])
    expect(result.data?.views[0].view.extraMeals).toEqual([])

    mocks.fetchExtraMeals.mockResolvedValue(fail)
    const failed = await loadShoppingStatic('h1', MONDAY, '2026-11-05', 'week')
    expect(failed.error).toBeNull()
    expect(failed.data?.views[1].view.extraMeals).toEqual([])
  })

  it('si no se puede leer lo añadido, la lista sale sin ello', async () => {
    mocks.fetchMealAdditions.mockResolvedValue(fail)
    expect((await loadShoppingStatic('h1', MONDAY, MONDAY, 'week')).error).toBeNull()
  })

  it('si no se puede saber qué está apuntado, es un error y no una lista de más', async () => {
    mocks.fetchMealConfirmations.mockResolvedValue(fail)
    expect((await loadShoppingStatic('h1', MONDAY, MONDAY, 'week')).error).not.toBeNull()
  })

  it('una semana pasada carga sin días', async () => {
    const result = await loadShoppingStatic('h1', MONDAY, '2026-11-20', 'week')
    expect(result.data?.views).toEqual([])
  })

  it('cualquier carga que falla es un error', async () => {
    mocks.fetchFoods.mockResolvedValue(fail)
    expect((await loadShoppingStatic('h1', MONDAY, MONDAY, 'week')).error).not.toBeNull()
  })

  it('un fallo al cargar el detalle de una dieta es un error', async () => {
    mocks.fetchDiet.mockResolvedValue(fail)
    expect((await loadShoppingStatic('h1', MONDAY, MONDAY, 'week')).error).not.toBeNull()
  })

  it('si no se puede construir un día, es un error y no una excepción', async () => {
    mocks.fetchProfiles.mockResolvedValue(ok(null))
    expect((await loadShoppingStatic('h1', MONDAY, MONDAY, 'week')).error).not.toBeNull()
  })
})

describe('loadShoppingStatic con varias semanas', () => {
  it('«hasta el final de la dieta» pide el plan de todo el rango y la dieta una sola vez', async () => {
    const data = dayData()
    mocks.fetchDiets.mockResolvedValue(ok(data.diets.map((diet) => ({ ...diet, rotationWeeks: 2 }))))
    const result = await loadShoppingStatic('h1', '2026-10-26', '2026-10-28', 'diet')
    expect(result.data?.range.mondays).toEqual(['2026-10-26', MONDAY])
    expect(result.data?.views).toHaveLength(12)
    expect(mocks.fetchPlanRange).toHaveBeenCalledWith('h1', '2026-10-26', '2026-11-15')
    expect(mocks.fetchDiet).toHaveBeenCalledTimes(1)
  })
})

describe('loadShoppingStock', () => {
  it('devuelve el stock y las compras de la semana', async () => {
    const purchase = { itemId: 'i', foodId: 'f', listWeek: MONDAY, location: 'fridge', createdAt: 'c', grams: 100, touched: false }
    mocks.fetchListPurchases.mockResolvedValue(ok([purchase]))
    const result = await loadShoppingStock('h1', [MONDAY, '2026-11-09'])
    expect(result.data).toEqual({ stock: [], purchases: [purchase], presence: new Map(), extras: [], skips: [] })
    // Lo añadido a mano se pide hasta el último lunes de la lista (el arrastre).
    expect(mocks.fetchShoppingExtras).toHaveBeenCalledWith('h1', '2026-11-09')
    expect(mocks.fetchListPurchases).toHaveBeenCalledWith('h1', [MONDAY, '2026-11-09'])
    // Los saltos, de las semanas de compra de la lista.
    expect(mocks.fetchShoppingSkips).toHaveBeenCalledWith('h1', [MONDAY, '2026-11-09'])
  })

  it('falla si fallan los saltos de «Esta vez no»', async () => {
    mocks.fetchStock.mockResolvedValue(ok([]))
    mocks.fetchListPurchases.mockResolvedValue(ok([]))
    mocks.fetchShoppingSkips.mockResolvedValue(fail)
    expect((await loadShoppingStock('h1', [MONDAY])).error).not.toBeNull()
  })

  it('falla si falla la presencia', async () => {
    mocks.fetchStock.mockResolvedValue(ok([]))
    mocks.fetchListPurchases.mockResolvedValue(ok([]))
    mocks.fetchFoodPresence.mockResolvedValue(fail)
    expect((await loadShoppingStock('h1', [MONDAY])).error).not.toBeNull()
  })

  it('falla si falla lo añadido a mano', async () => {
    mocks.fetchStock.mockResolvedValue(ok([]))
    mocks.fetchListPurchases.mockResolvedValue(ok([]))
    mocks.fetchShoppingExtras.mockResolvedValue(fail)
    expect((await loadShoppingStock('h1', [MONDAY])).error).not.toBeNull()
  })

  it('falla si falla cualquiera de las dos', async () => {
    mocks.fetchStock.mockResolvedValue(fail)
    expect((await loadShoppingStock('h1', [MONDAY])).error).not.toBeNull()
  })
})

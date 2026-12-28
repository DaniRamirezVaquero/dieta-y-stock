import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  fetchMembers: vi.fn(),
  fetchDiets: vi.fn(),
  fetchDiet: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
  fetchPlanRecords: vi.fn(),
  fetchProfiles: vi.fn(),
  fetchMeasurements: vi.fn(),
  fetchDailyActivity: vi.fn(),
  fetchMealAdditions: vi.fn(),
  fetchMealConfirmations: vi.fn(),
}))
vi.mock('@/lib/mealLogs', () => ({ fetchMealConfirmations: mocks.fetchMealConfirmations }))
vi.mock('@/lib/foodExclusionsData', () => ({ fetchFoodExclusions: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/compensationData', () => ({
  fetchCompensations: vi.fn(async () => ({ data: { records: [], lightenings: [] }, error: null })),
}))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: mocks.rpc, from: mocks.from } }))
vi.mock('@/lib/targetPeriods', async (original) => ({
  ...(await original<object>()),
  fetchTargetPeriods: async () => ({ data: [], error: null }),
}))
vi.mock('@/lib/household', () => ({ fetchMembers: mocks.fetchMembers }))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  fetchDiets: mocks.fetchDiets,
  fetchDiet: mocks.fetchDiet,
}))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
}))
vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDishes: mocks.fetchDishes,
}))
vi.mock('@/lib/plan', () => ({ fetchPlanRecords: mocks.fetchPlanRecords }))
vi.mock('@/lib/mealAdditions', () => ({ fetchMealAdditions: mocks.fetchMealAdditions }))
vi.mock('@/lib/profiles', () => ({
  fetchProfiles: mocks.fetchProfiles,
  fetchMeasurements: mocks.fetchMeasurements,
  fetchHouseholdMealTimes: async () => ({ data: new Map(), error: null }),
}))
vi.mock('@/lib/activity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/activity')>()),
  fetchDailyActivity: mocks.fetchDailyActivity,
}))

import { FOODS, LENTEJAS_CON_POLLO, foodItem, makeDiet, makeProfile, option, dishItem, slot, summary } from '@/test/dayFixtures'
import { measurement } from '@/test/dayData'
import { LOAD_FAILED } from '@/lib/catalogErrors'
import { fetchMealNeeds, NEEDS_SYNC_FAILED, syncMealNeeds, toFoodGrams } from './mealNeedsSync'
import { proposePacks } from './packProposal'

const ok = <T>(data: T) => ({ data, error: null })
const DIET = makeDiet('d1', '2026-10-26', [slot('lunch', [option('Lentejas', [dishItem(LENTEJAS_CON_POLLO)])])])
const EMPTY = { choices: [], personChoices: [], away: [], batches: [] }

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
  mocks.fetchMembers.mockResolvedValue(ok([{ userId: 'u1' }, { userId: 'u2' }]))
  mocks.fetchDiets.mockResolvedValue(ok([summary('d1', '2026-10-26')]))
  mocks.fetchDiet.mockResolvedValue(ok(DIET))
  mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
  mocks.fetchDishes.mockResolvedValue(ok([LENTEJAS_CON_POLLO]))
  mocks.fetchPlanRecords.mockResolvedValue(ok(EMPTY))
  mocks.fetchProfiles.mockResolvedValue(ok([makeProfile('u1'), makeProfile('u2')]))
  mocks.fetchMeasurements.mockResolvedValue(ok([measurement('u1', 83, 22), measurement('u2', 60, 28)]))
  mocks.fetchDailyActivity.mockResolvedValue(ok([]))
  mocks.fetchMealAdditions.mockResolvedValue(ok([]))
  mocks.fetchMealConfirmations.mockResolvedValue(ok([]))
  mocks.rpc.mockResolvedValue({ error: null })
})

describe('syncMealNeeds', () => {
  it('con la comida apuntada a medias, los gramos son solo los de quien falta', async () => {
    await syncMealNeeds('h1', '2026-11-03')
    const whole = mocks.rpc.mock.calls[0][1].needs[0].food_grams[FOODS.pollo.id]
    mocks.rpc.mockClear()
    mocks.fetchMealConfirmations.mockResolvedValue(
      ok([{ date: '2026-11-03', meal: 'lunch', missing: [], logs: [{ userId: 'u1', status: 'away', macros: null }] }]),
    )
    await syncMealNeeds('h1', '2026-11-03')
    const [today, tomorrow] = mocks.rpc.mock.calls[0][1].needs
    expect(today.diner_ids).toEqual(['u1', 'u2'])
    expect(today.food_grams[FOODS.pollo.id]).toBeLessThan(whole)
    expect(tomorrow.food_grams[FOODS.pollo.id]).toBe(whole)
  })

  it('sube las necesidades de hoy … hoy + 7 en snake_case', async () => {
    const result = await syncMealNeeds('h1', '2026-11-03')
    expect(result.error).toBeNull()
    const [name, args] = mocks.rpc.mock.calls[0]
    expect(name).toBe('sync_meal_needs')
    expect(args.hid).toBe('h1')
    expect(args.from_date).toBe('2026-11-03')
    expect(args.to_date).toBe('2026-11-10')
    expect(args.needs).toHaveLength(8)
    expect(args.needs[0]).toEqual({
      date: '2026-11-03',
      meal: 'lunch',
      food_ids: expect.arrayContaining([FOODS.pollo.id]),
      dish_ids: [LENTEJAS_CON_POLLO.id],
      diner_ids: ['u1', 'u2'],
      food_grams: expect.any(Object),
      shake_user_ids: [],
    })
  })

  it('sube quién tiene el batido en cada comida, también si esa comida no lleva nada más', async () => {
    mocks.fetchMealAdditions.mockResolvedValue(
      ok([{ id: 'a1', date: '2026-11-03', meal: 'mid_morning', userId: 'u1', foodId: FOODS.whey.id, grams: 30, kind: 'shake' }]),
    )
    await syncMealNeeds('h1', '2026-11-03')
    const needs = mocks.rpc.mock.calls[0][1].needs as Array<{ date: string; meal: string; shake_user_ids: string[] }>
    expect(needs.find((need) => need.date === '2026-11-03' && need.meal === 'mid_morning')?.shake_user_ids).toEqual(['u1'])
    expect(needs.find((need) => need.date === '2026-11-03' && need.meal === 'lunch')?.shake_user_ids).toEqual([])
  })

  it('sube los gramos por alimento de cada comida', async () => {
    await syncMealNeeds('h1', '2026-11-03')
    const grams = mocks.rpc.mock.calls[0][1].needs[0].food_grams as Record<string, number>
    expect(grams[FOODS.pollo.id]).toBeGreaterThan(0)
    expect(Object.keys(grams).every((id) => mocks.rpc.mock.calls[0][1].needs[0].food_ids.includes(id))).toBe(true)
  })

  it.each([
    ['perfiles', () => mocks.fetchProfiles.mockResolvedValue({ data: null, error: { message: 'x' } })],
    ['medidas', () => mocks.fetchMeasurements.mockResolvedValue({ data: null, error: { message: 'x' } })],
  ])('si fallan %s sube igual, con food_grams vacío', async (_name, breakIt) => {
    breakIt()
    const result = await syncMealNeeds('h1', '2026-11-03')
    expect(result.error).toBeNull()
    expect(mocks.rpc.mock.calls[0][1].needs[0].food_grams).toEqual({})
  })

  it('si el cálculo de gramos lanza, sube igual sin cantidades', async () => {
    mocks.fetchProfiles.mockResolvedValue(ok([null]))
    const result = await syncMealNeeds('h1', '2026-11-03')
    expect(result.error).toBeNull()
    expect(mocks.rpc.mock.calls[0][1].needs[0].food_grams).toEqual({})
  })

  it('cuenta con lo añadido de esos días (un batido movido cambia qué se come)', async () => {
    await syncMealNeeds('h1', '2026-11-03')
    expect(mocks.fetchMealAdditions).toHaveBeenCalledWith('h1', '2026-11-03', '2026-11-10')
  })

  it('si no se puede leer lo añadido, sube igual', async () => {
    mocks.fetchMealAdditions.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await syncMealNeeds('h1', '2026-11-03')).error).toBeNull()
  })

  it('carga las dos semanas del horizonte y la dieta una sola vez', async () => {
    await syncMealNeeds('h1', '2026-11-05') // jueves: el horizonte cruza al lunes siguiente
    expect(mocks.fetchPlanRecords.mock.calls.map((call) => call[1])).toEqual(['2026-11-02', '2026-11-09'])
    expect(mocks.fetchDiet).toHaveBeenCalledTimes(1)
  })

  it('si hoy es lunes, hoy + 7 es el lunes siguiente: dos semanas', async () => {
    await syncMealNeeds('h1', '2026-11-02')
    expect(mocks.fetchPlanRecords).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['miembros', () => mocks.fetchMembers.mockResolvedValue({ data: null, error: { message: 'x' } })],
    ['dietas', () => mocks.fetchDiets.mockResolvedValue({ data: null, error: { message: 'x' } })],
    ['alimentos', () => mocks.fetchFoods.mockResolvedValue({ data: null, error: { message: 'x' } })],
    ['platos', () => mocks.fetchDishes.mockResolvedValue({ data: null, error: { message: 'x' } })],
    ['plan', () => mocks.fetchPlanRecords.mockResolvedValue({ data: null, error: { message: 'x' } })],
    ['detalle de dieta', () => mocks.fetchDiet.mockResolvedValue({ data: null, error: { message: 'x' } })],
    ['rpc', () => mocks.rpc.mockResolvedValue({ error: { message: 'x' } })],
  ])('si falla %s devuelve un error y no sube nada o lo avisa', async (_name, breakIt) => {
    breakIt()
    const result = await syncMealNeeds('h1', '2026-11-03')
    expect(result.error?.message).toBe(NEEDS_SYNC_FAILED)
  })

  it('una dieta borrada entre cargas simplemente no aparece', async () => {
    mocks.fetchDiet.mockResolvedValue(ok(null))
    const result = await syncMealNeeds('h1', '2026-11-03')
    expect(result.error).toBeNull()
    expect(mocks.rpc.mock.calls[0][1].needs).toEqual([])
  })
})

describe('fetchMealNeeds', () => {
  function query(result: unknown) {
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      gte: vi.fn(() => chain),
      lte: vi.fn(() => Promise.resolve(result)),
    }
    mocks.from.mockReturnValue(chain)
    return chain
  }

  it('lee solo las columnas necesarias del rango y de la casa', async () => {
    const row = { need_date: '2026-11-04', meal: 'dinner', food_ids: ['a'], dish_ids: [], diner_ids: ['u1'], food_grams: { a: 300, b: 'x' } }
    const chain = query({ data: [row], error: null })

    const result = await fetchMealNeeds('h1', '2026-11-03', '2026-11-04')

    expect(mocks.from).toHaveBeenCalledWith('meal_needs')
    expect(chain.select).toHaveBeenCalledWith('need_date, meal, food_ids, dish_ids, diner_ids, food_grams')
    expect(chain.eq).toHaveBeenCalledWith('household_id', 'h1')
    expect(chain.gte).toHaveBeenCalledWith('need_date', '2026-11-03')
    expect(chain.lte).toHaveBeenCalledWith('need_date', '2026-11-04')
    expect(result.data).toEqual([{ date: '2026-11-04', meal: 'dinner', foodIds: ['a'], dishIds: [], dinerIds: ['u1'], foodGrams: { a: 300 } }])
  })

  // Camino de producción entero (issue 286): la sincronización calcula y sube sin nombre de opción, la lectura lo
  // recupera del cálculo de la sesión y la propuesta de paquetes nombra la opción del alimento suelto.
  async function syncLooseChicken() {
    mocks.fetchDiet.mockResolvedValue(
      ok(makeDiet('d1', '2026-10-26', [slot('lunch', [option('Pollo a la plancha', [foodItem(FOODS.pollo, 150)])])])),
    )
    await syncMealNeeds('h1', '2026-11-03')
    const uploaded = mocks.rpc.mock.calls[0][1].needs as Array<Record<string, unknown>>
    expect(uploaded[0]).not.toHaveProperty('option_name')
    return uploaded.map((need) => ({
      need_date: need.date,
      meal: need.meal,
      food_ids: need.food_ids,
      dish_ids: need.dish_ids,
      diner_ids: need.diner_ids,
      food_grams: need.food_grams,
    }))
  }

  it('el alimento suelto sin plato llega con el nombre de la opción a la propuesta de paquetes', async () => {
    query({ data: await syncLooseChicken(), error: null })
    const result = await fetchMealNeeds('h1', '2026-11-03', '2026-11-10')
    const proposal = proposePacks({
      needs: result.data!,
      catalog: { foods: new Map([[FOODS.pollo.id, FOODS.pollo]]), dishes: new Map() },
      foodId: FOODS.pollo.id,
      purchaseDate: '2026-11-03',
      quantity: 5000,
    })
    expect(proposal.packs.length).toBeGreaterThan(0)
    expect(proposal.packs[0].dishName).toBe('Pollo a la plancha')
  })

  it('sin sincronización de esa casa en la sesión, lo leído viene sin nombre de opción', async () => {
    const row = { need_date: '2026-11-05', meal: 'lunch', food_ids: [FOODS.pollo.id], dish_ids: [], diner_ids: ['u1'], food_grams: { [FOODS.pollo.id]: 300 } }
    query({ data: [row], error: null })
    const result = await fetchMealNeeds('h-otra', '2026-11-03', '2026-11-10')
    expect(result.data![0].optionName).toBeUndefined()
  })

  it('si lo subido ya no es la comida calculada, el nombre viejo no se le pega', async () => {
    const rows = await syncLooseChicken()
    // Otra persona cambió el plan y lo subió: misma fecha y comida, otro alimento.
    query({ data: [{ ...rows[2], food_ids: [FOODS.pavo.id], food_grams: { [FOODS.pavo.id]: 300 } }], error: null })
    const result = await fetchMealNeeds('h1', '2026-11-03', '2026-11-10')
    expect(result.data![0].optionName).toBeUndefined()
  })

  it('si falla devuelve un error', async () => {
    query({ data: null, error: { message: 'x' } })
    const result = await fetchMealNeeds('h1', '2026-11-03', '2026-11-04')
    expect(result.data).toBeNull()
    expect(result.error?.message).toBe(LOAD_FAILED)
  })
})

describe('toFoodGrams', () => {
  it('solo deja los números finitos mayores que 0', () => {
    expect(toFoodGrams(null)).toEqual({})
    expect(toFoodGrams([300])).toEqual({})
    expect(toFoodGrams({ a: 'x', b: 300, c: 0, d: -1, e: null })).toEqual({ b: 300 })
  })
})

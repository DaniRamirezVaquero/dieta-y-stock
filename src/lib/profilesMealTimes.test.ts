import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))

import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import {
  DAY_CUTOFF_INVALID,
  DAY_CUTOFF_SAVE_FAILED,
  fetchDayCutoff,
  saveDayCutoff,
  fetchHouseholdMealTimes,
  fetchMealTimes,
  MEAL_TIMES_INVALID,
  MEAL_TIMES_LOAD_FAILED,
  MEAL_TIMES_SAVE_FAILED,
  saveMealTimes,
} from './profiles'

function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'maybeSingle']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}

beforeEach(() => {
  from.mockReset()
  rpc.mockReset()
})

describe('fetchMealTimes', () => {
  it('pone las filas guardadas sobre las horas por defecto', async () => {
    from.mockReturnValue(
      queryChain({
        data: [
          { day_kind: 'workday', meal: 'lunch', at: '14:00:00' },
          { day_kind: 'weekend', meal: 'dinner', at: '22:15:00' },
        ],
        error: null,
      }),
    )
    const { data } = await fetchMealTimes('h1', 'u1')
    expect(from).toHaveBeenCalledWith('meal_times')
    expect(data?.workday.lunch).toBe('14:00')
    expect(data?.workday.dinner).toBe('21:30')
    expect(data?.weekend.dinner).toBe('22:15')
  })

  it('avisa si falla', async () => {
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    expect((await fetchHouseholdMealTimes('h1')).error?.message).toBe(MEAL_TIMES_LOAD_FAILED)
  })

  it('las de toda la casa, separadas por persona', async () => {
    from.mockReturnValue(
      queryChain({
        data: [
          { user_id: 'u1', day_kind: 'workday', meal: 'lunch', at: '14:00:00' },
          { user_id: 'u2', day_kind: 'workday', meal: 'lunch', at: '15:30:00' },
        ],
        error: null,
      }),
    )
    const { data } = await fetchHouseholdMealTimes('h1')
    expect(data?.get('u1')?.workday.lunch).toBe('14:00')
    expect(data?.get('u2')?.workday).toEqual({ ...DEFAULT_MEAL_TIMES.workday, lunch: '15:30' })
  })

  it('avisa si falla la de una persona', async () => {
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    expect((await fetchMealTimes('h1', 'u1')).error?.message).toBe(MEAL_TIMES_LOAD_FAILED)
  })
})

describe('saveMealTimes', () => {
  it('guarda las 10 horas por RPC', async () => {
    rpc.mockResolvedValue({ error: null })
    const result = await saveMealTimes('h1', 'u1', DEFAULT_MEAL_TIMES)
    expect(result.error).toBeNull()
    const [name, args] = rpc.mock.calls[0]
    expect(name).toBe('save_meal_times')
    expect(args).toMatchObject({ hid: 'h1', uid: 'u1' })
    expect(args.times).toHaveLength(10)
    expect(args.times[0]).toEqual({ day_kind: 'workday', meal: 'breakfast', at: '08:00' })
  })

  it('rechaza una hora mal escrita sin llamar a la base', async () => {
    const times = { ...DEFAULT_MEAL_TIMES, workday: { ...DEFAULT_MEAL_TIMES.workday, lunch: '' } }
    expect((await saveMealTimes('h1', 'u1', times)).error?.message).toBe(MEAL_TIMES_INVALID)
    expect(from).not.toHaveBeenCalled()
  })

  it('avisa si falla', async () => {
    rpc.mockResolvedValue({ error: { message: 'boom' } })
    expect((await saveMealTimes('h1', 'u1', DEFAULT_MEAL_TIMES)).error?.message).toBe(MEAL_TIMES_SAVE_FAILED)
  })
})

describe('inicio del día', () => {
  it('lee la hora guardada y, sin fila, la de por defecto', async () => {
    from.mockReturnValueOnce(queryChain({ data: { starts_at: '03:30:00' }, error: null }))
    expect((await fetchDayCutoff('h1', 'u1')).data).toBe('03:30')
    expect(from).toHaveBeenCalledWith('day_cutoffs')
    from.mockReturnValueOnce(queryChain({ data: null, error: null }))
    // En las pruebas el corte por defecto es 00:00 (vitest.config.ts).
    expect((await fetchDayCutoff('h1', 'u1')).data).toBe('00:00')
  })

  it('guarda con la RPC y no admite pasar de las 06:00', async () => {
    rpc.mockResolvedValue({ error: null })
    expect((await saveDayCutoff('h1', 'u1', '05:00')).data).toBe('05:00')
    expect(rpc).toHaveBeenCalledWith('save_day_cutoff', { hid: 'h1', uid: 'u1', starts: '05:00' })
    for (const late of ['06:30', '12:00', '']) expect((await saveDayCutoff('h1', 'u1', late)).error?.message).toBe(DAY_CUTOFF_INVALID)
    rpc.mockResolvedValue({ error: { message: 'x' } })
    expect((await saveDayCutoff('h1', 'u1', '05:00')).error?.message).toBe(DAY_CUTOFF_SAVE_FAILED)
  })
})

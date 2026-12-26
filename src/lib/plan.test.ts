import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays } from '@/lib/dates'
import { diet, option, slot } from '@/lib/planTestKit'

const { from, rpc, markPlanChanged } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), markPlanChanged: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
vi.mock('@/lib/scheduleSignal', () => ({ markPlanChanged }))
const diets = vi.hoisted(() => ({ fetchDiets: vi.fn(), fetchDiet: vi.fn() }))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  ...diets,
}))

import {
  addAwayEntries,
  createAwayRule,
  createBatch,
  deleteBatch,
  fetchAwayRules,
  fetchBatchPlan,
  fetchManualAway,
  fetchPlanRange,
  fetchPlanRecords,
  removeAwayEntries,
  removeAwayRule,
  savePlan,
  setAway,
  setAwayRange,
  setPersonChoices,
} from './plan'

type Chain = Record<string, ReturnType<typeof vi.fn>>

function queryChain(result: unknown): Chain {
  const chain: Chain = {}
  for (const method of ['select', 'eq', 'gte', 'lte', 'in', 'or', 'order', 'range', 'delete', 'insert', 'update', 'upsert']) chain[method] = vi.fn(() => chain)
  Object.assign(chain, {
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
  })
  return chain
}

const ok = (data: unknown) => ({ data, error: null })
const bad = { data: null, error: { message: 'boom' } }
// Fila de plan_away_rules: desayuno de u1 los lunes desde el 2 nov (lunes).
const ruleRow = { id: 'r1', user_id: 'u1', meal: 'breakfast', weekdays: [1], starts_on: '2026-11-02', ends_on: null }

beforeEach(() => {
  from.mockReset()
  rpc.mockReset()
  markPlanChanged.mockReset()
})

describe('fetchPlanRecords', () => {
  const route = (
    choices: unknown,
    away: unknown,
    batches: unknown,
    rules: unknown = ok([]),
    skips: unknown = ok([]),
    personChoices: unknown = ok([]),
  ) => {
    const results: Record<string, unknown> = {
      plan_choices: choices,
      plan_person_choices: personChoices,
      plan_away: away,
      cooking_batch_meals: batches,
      plan_away_rules: rules,
      plan_away_skips: skips,
    }
    from.mockImplementation((table: string) => queryChain(results[table]))
  }

  it('devuelve elecciones, ausencias y tandas agrupadas', async () => {
    route(
      ok([{ plan_date: '2026-11-02', meal: 'lunch', option_id: 'o1' }]),
      ok([{ plan_date: '2026-11-02', meal: 'lunch', user_id: 'u1' }]),
      ok([
        { plan_date: '2026-11-03', meal: 'lunch', cooking_batches: { id: 'b1', dish_id: 'd1', cook_on: '2026-11-02' } },
        { plan_date: '2026-11-04', meal: 'dinner', cooking_batches: { id: 'b1', dish_id: 'd1', cook_on: '2026-11-02' } },
        { plan_date: '2026-11-05', meal: 'dinner', cooking_batches: null },
      ]),
    )
    const result = await fetchPlanRecords('h1', '2026-11-02')
    expect(result.data).toEqual({
      choices: [{ date: '2026-11-02', meal: 'lunch', optionId: 'o1' }],
      personChoices: [],
      away: [{ date: '2026-11-02', meal: 'lunch', userId: 'u1' }],
      ruleAway: [],
      batches: [
        {
          id: 'b1',
          dishId: 'd1',
          cookOn: '2026-11-02',
          meals: [
            { date: '2026-11-03', meal: 'lunch' },
            { date: '2026-11-04', meal: 'dinner' },
          ],
        },
      ],
    })
  })
  it('trae las elecciones por persona', async () => {
    route(ok([]), ok([]), ok([]), ok([]), ok([]), ok([{ plan_date: '2026-11-02', meal: 'lunch', user_id: 'u2', option_id: 'o2' }]))
    const result = await fetchPlanRecords('h1', '2026-11-02')
    expect(result.data?.personChoices).toEqual([{ date: '2026-11-02', meal: 'lunch', userId: 'u2', optionId: 'o2' }])
  })
  it('falla si falla la consulta de las elecciones por persona', async () => {
    route(ok([]), ok([]), ok([]), ok([]), ok([]), bad)
    expect((await fetchPlanRecords('h1', '2026-11-02')).error?.message).toContain('No se han podido cargar')
  })
  it('filtra por casa y por la semana de lunes a domingo', async () => {
    route(ok([]), ok([]), ok([]))
    await fetchPlanRecords('h1', '2026-11-02')
    const chain = from.mock.results[0].value as Chain
    expect(chain.eq).toHaveBeenCalledWith('household_id', 'h1')
    expect(chain.gte).toHaveBeenCalledWith('plan_date', '2026-11-02')
    expect(chain.lte).toHaveBeenCalledWith('plan_date', '2026-11-08')
  })
  it('fetchPlanRange filtra entre las fechas dadas, no solo una semana', async () => {
    route(ok([]), ok([]), ok([]))
    await fetchPlanRange('h1', '2026-11-04', '2026-11-15')
    const chain = from.mock.results[0].value as Chain
    expect(chain.gte).toHaveBeenCalledWith('plan_date', '2026-11-04')
    expect(chain.lte).toHaveBeenCalledWith('plan_date', '2026-11-15')
  })
  it('dice qué cubren las reglas, también lo anulado ese día', async () => {
    route(
      ok([]),
      ok([]),
      ok([]),
      ok([{ ...ruleRow, weekdays: [1, 3] }]),
      ok([{ plan_date: '2026-11-04', meal: ruleRow.meal, user_id: ruleRow.user_id }]),
    )
    const result = await fetchPlanRecords('h1', '2026-11-02')

    expect(result.data!.ruleAway!.length).toBeGreaterThan(result.data!.away.length)
  })
  it('suma a las ausencias las de las reglas, menos las anuladas', async () => {
    route(
      ok([]),
      ok([{ plan_date: '2026-11-03', meal: 'lunch', user_id: 'u2' }]),
      ok([]),
      ok([{ ...ruleRow, weekdays: [3, 1] }]),
      ok([{ plan_date: '2026-11-04', meal: 'breakfast', user_id: 'u1' }]),
    )
    const result = await fetchPlanRecords('h1', '2026-11-02')
    expect(result.data?.away).toEqual([
      { date: '2026-11-03', meal: 'lunch', userId: 'u2' },
      { date: '2026-11-02', meal: 'breakfast', userId: 'u1' },
    ])
  })
  it('solo pide las reglas que tocan esas fechas', async () => {
    const rules = queryChain(ok([]))
    from.mockImplementation((table: string) => (table === 'plan_away_rules' ? rules : queryChain(ok([]))))
    await fetchPlanRange('h1', '2026-11-04', '2026-11-15')
    expect(rules.eq).toHaveBeenCalledWith('household_id', 'h1')
    expect(rules.lte).toHaveBeenCalledWith('starts_on', '2026-11-15')
    expect(rules.or).toHaveBeenCalledWith('ends_on.is.null,ends_on.gte.2026-11-04')
  })
  it.each([
    ['las elecciones', bad, ok([]), ok([]), ok([]), ok([])],
    ['las ausencias', ok([]), bad, ok([]), ok([]), ok([])],
    ['las tandas', ok([]), ok([]), bad, ok([]), ok([])],
    ['las reglas', ok([]), ok([]), ok([]), bad, ok([])],
    ['las anulaciones', ok([]), ok([]), ok([]), ok([]), bad],
  ])('falla si falla la consulta de %s', async (_name, a, b, c, d, e) => {
    route(a, b, c, d, e)
    const result = await fetchPlanRecords('h1', '2026-11-02')
    expect(result.error?.message).toContain('No se han podido cargar')
  })
})

describe('savePlan', () => {
  it('manda las elecciones y las comidas que salen de su tanda', async () => {
    rpc.mockResolvedValue({ error: null })
    const result = await savePlan(
      'h1',
      [{ date: '2026-11-02', meal: 'lunch', optionId: null }],
      [{ date: '2026-11-03', meal: 'dinner' }],
    )
    expect(result.error).toBeNull()
    expect(rpc).toHaveBeenCalledWith('save_plan', {
      hid: 'h1',
      choices: [{ plan_date: '2026-11-02', meal: 'lunch', option_id: null }],
      dropped_batch_meals: [{ plan_date: '2026-11-03', meal: 'dinner' }],
    })
  })
  it('traduce el error de la base de datos', async () => {
    rpc.mockResolvedValue({ error: { message: 'plan_choices_option_fkey' } })
    expect((await savePlan('h1', [], [])).error?.message).toContain('Recarga el plan')
  })
})

describe('setPersonChoices', () => {
  const change = { date: '2026-11-02', meal: 'lunch' as const, userId: 'u2' }

  it('manda las elecciones por persona y avisa de que el plan ha cambiado', async () => {
    rpc.mockResolvedValue({ error: null })
    const result = await setPersonChoices('h1', [
      { ...change, optionId: 'o2' },
      { ...change, userId: 'u1', optionId: null },
    ])
    expect(result.error).toBeNull()
    expect(rpc).toHaveBeenCalledWith('set_person_choices', {
      hid: 'h1',
      choices: [
        { plan_date: '2026-11-02', meal: 'lunch', user_id: 'u2', option_id: 'o2' },
        { plan_date: '2026-11-02', meal: 'lunch', user_id: 'u1', option_id: null },
      ],
    })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })
  it('traduce el error y no avisa de cambios', async () => {
    rpc.mockResolvedValue({ error: { message: 'invalid_choice' } })
    expect((await setPersonChoices('h1', [{ ...change, optionId: 'x' }])).error?.message).toContain('Recarga e inténtalo')
    expect(markPlanChanged).not.toHaveBeenCalled()
  })
})

describe('setAway', () => {
  const entry = { date: '2026-11-02', meal: 'lunch' as const, userId: 'u1' }

  it.each([true, false])('lo decide la base de datos (away=%s)', async (away) => {
    rpc.mockResolvedValue({ error: null })
    expect((await setAway('h1', entry, away)).error).toBeNull()
    expect(rpc).toHaveBeenCalledWith('set_plan_away', {
      hid: 'h1',
      on_date: '2026-11-02',
      which_meal: 'lunch',
      person: 'u1',
      away,
    })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })
  it('traduce el error y no avisa de cambios', async () => {
    rpc.mockResolvedValue({ error: { message: 'invalid_away' } })
    expect((await setAway('h1', entry, true)).error?.message).toContain('Recarga el plan')
    expect(markPlanChanged).not.toHaveBeenCalled()
  })
})

describe('fetchAwayRules', () => {
  it('devuelve las reglas de la casa con los días ordenados', async () => {
    const chain = queryChain(ok([{ ...ruleRow, weekdays: [3, 1], ends_on: '2026-12-01' }]))
    from.mockReturnValue(chain)
    const result = await fetchAwayRules('h1')
    expect(chain.eq).toHaveBeenCalledWith('household_id', 'h1')
    expect(chain.order).toHaveBeenCalledWith('starts_on')
    expect(result.data).toEqual([
      { id: 'r1', userId: 'u1', meal: 'breakfast', weekdays: [1, 3], startsOn: '2026-11-02', endsOn: '2026-12-01' },
    ])
  })
  it('falla con mensaje', async () => {
    from.mockReturnValue(queryChain(bad))
    expect((await fetchAwayRules('h1')).error?.message).toMatch(/cargar/)
  })
})

describe('createAwayRule', () => {
  const input = { userId: 'u1', meal: 'breakfast' as const, weekdays: [1 as const], startsOn: '2026-11-30', endsOn: null }

  it('guarda la regla y avisa de que el plan ha cambiado', async () => {
    const chain = queryChain({ error: null })
    from.mockReturnValue(chain)
    expect((await createAwayRule('h1', input)).error).toBeNull()
    expect(from).toHaveBeenCalledWith('plan_away_rules')
    expect(chain.insert).toHaveBeenCalledWith({
      household_id: 'h1',
      user_id: 'u1',
      meal: 'breakfast',
      weekdays: [1],
      starts_on: '2026-11-30',
      ends_on: null,
    })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })
  it('traduce el error', async () => {
    from.mockReturnValue(queryChain({ error: { message: 'plan_away_rules_member_fkey' } }))
    expect((await createAwayRule('h1', input)).error?.message).toContain('ya no está')
    expect(markPlanChanged).not.toHaveBeenCalled()
  })
})

describe('removeAwayRule', () => {
  const rule = {
    id: 'r1',
    userId: 'u1',
    meal: 'breakfast' as const,
    weekdays: [1 as const],
    startsOn: '2026-11-30',
    endsOn: null,
  }

  it('borra la que aún no ha empezado', async () => {
    const chain = queryChain(ok([{ id: 'r1' }]))
    from.mockReturnValue(chain)
    expect((await removeAwayRule(rule, '2026-11-30')).error).toBeNull()
    expect(chain.delete).toHaveBeenCalled()
    expect(chain.update).not.toHaveBeenCalled()
    expect(chain.eq).toHaveBeenCalledWith('id', 'r1')
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })
  it('termina ayer la que ya empezó', async () => {
    const chain = queryChain(ok([{ id: 'r1' }]))
    from.mockReturnValue(chain)
    expect((await removeAwayRule(rule, '2026-12-10')).error).toBeNull()
    expect(chain.update).toHaveBeenCalledWith({ ends_on: '2026-12-09' })
    expect(chain.delete).not.toHaveBeenCalled()
  })
  it('avisa si ya no se puede tocar (0 filas)', async () => {
    from.mockReturnValue(queryChain(ok([])))
    expect((await removeAwayRule(rule, '2026-11-30')).error?.message).toContain('Ya no existe')
    expect(markPlanChanged).not.toHaveBeenCalled()
  })
  it('falla con un mensaje de borrado', async () => {
    from.mockReturnValue(queryChain(bad))
    expect((await removeAwayRule(rule, '2026-11-30')).error?.message).toContain('No se ha podido borrar')
  })
})

describe('createBatch', () => {
  const input = { dishId: 'd1', cookOn: '2026-11-02', meals: [{ date: '2026-11-03', meal: 'lunch' as const }] }

  it('devuelve el id de la tanda', async () => {
    rpc.mockResolvedValue({ data: 'b1', error: null })
    const result = await createBatch('h1', input)
    expect(result.data).toBe('b1')
    expect(rpc).toHaveBeenCalledWith('create_cooking_batch', {
      hid: 'h1',
      dish: 'd1',
      cook_on: '2026-11-02',
      meals: [{ plan_date: '2026-11-03', meal: 'lunch' }],
    })
  })
  it('traduce el error', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'invalid_batch' } })
    expect((await createBatch('h1', input)).error?.message).toContain('dos comidas')
  })
})

describe('deleteBatch', () => {
  it('borra la tanda', async () => {
    from.mockReturnValue(queryChain(ok([{ id: 'b1' }])))
    expect((await deleteBatch('b1')).error).toBeNull()
  })
  it('avisa si ya no existía', async () => {
    from.mockReturnValue(queryChain(ok([])))
    expect((await deleteBatch('b1')).error?.message).toContain('Ya no existe')
  })
  it('falla con un mensaje de borrado', async () => {
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    expect((await deleteBatch('b1')).error?.message).toContain('No se ha podido borrar')
  })
})

describe('fetchBatchPlan', () => {
  it('trae todas las comidas de la tanda y las ausencias de esas fechas', async () => {
    const meals = queryChain(ok([{ plan_date: '2026-11-08', meal: 'lunch' }, { plan_date: '2026-11-09', meal: 'lunch' }]))
    const away = queryChain(ok([{ plan_date: '2026-11-09', meal: 'lunch', user_id: 'u2' }]))
    const skips = queryChain(ok([]))
    const tables: Record<string, Chain> = {
      cooking_batch_meals: meals,
      plan_away: away,
      plan_away_rules: queryChain(ok([])),
      plan_away_skips: skips,
      plan_person_choices: queryChain(ok([])),
    }
    from.mockImplementation((table: string) => tables[table])
    const result = await fetchBatchPlan('h1', 'b1')
    expect(meals.eq).toHaveBeenCalledWith('batch_id', 'b1')
    expect(away.in).toHaveBeenCalledWith('plan_date', ['2026-11-08', '2026-11-09'])
    expect(skips.in).toHaveBeenCalledWith('plan_date', ['2026-11-08', '2026-11-09'])
    expect(result.data).toEqual({
      meals: [{ date: '2026-11-08', meal: 'lunch' }, { date: '2026-11-09', meal: 'lunch' }],
      away: [{ date: '2026-11-09', meal: 'lunch', userId: 'u2' }],
    })
  })

  it('incluye la ausencia de una regla que cubre una comida de la tanda', async () => {
    const tables: Record<string, unknown> = {
      cooking_batch_meals: ok([{ plan_date: '2026-11-09', meal: 'breakfast' }]),
      plan_away: ok([]),
      plan_away_rules: ok([ruleRow]),
      plan_away_skips: ok([]),
      plan_person_choices: ok([]),
    }
    from.mockImplementation((table: string) => queryChain(tables[table]))
    const result = await fetchBatchPlan('h1', 'b1')
    expect(result.data?.away).toEqual([{ date: '2026-11-09', meal: 'breakfast', userId: 'u1' }])
  })

  // Tanda de d1 con dos almuerzos; u2 elige otra cosa el primero. «descartada» ya no está entre las del bloque.
  const optOutTables = (choices: unknown[] = []) => {
    const week = diet('dA', '2026-11-02', [
      slot('s-lunch', 'lunch', null, null, [option('casa', 'Casa', ['d1']), option('con', 'Con', ['d1']), option('sin', 'Sin', ['d2'])]),
    ])
    diets.fetchDiets.mockResolvedValue(ok([week]))
    diets.fetchDiet.mockResolvedValue(ok(week))
    const tables: Record<string, unknown> = {
      cooking_batch_meals: ok(
        ['2026-11-08', '2026-11-09'].map((date) => ({ plan_date: date, meal: 'lunch', cooking_batches: { dish_id: 'd1' } })),
      ),
      plan_away: ok([]),
      plan_away_rules: ok([]),
      plan_away_skips: ok([]),
      plan_person_choices: ok(choices),
    }
    from.mockImplementation((table: string) => queryChain(tables[table]))
  }
  const own = (user: string, optionId: string, meal = 'lunch') => ({
    plan_date: '2026-11-08',
    meal,
    user_id: user,
    option_id: optionId,
  })

  it('cuenta como fuera de la tanda a quien elige una opción sin el plato', async () => {
    optOutTables([own('u2', 'sin'), own('u1', 'con')])
    expect((await fetchBatchPlan('h1', 'b1')).data?.away).toEqual([{ date: '2026-11-08', meal: 'lunch', userId: 'u2' }])
  })
  it('una elección que ya no es del bloque no saca de la tanda: se come la de la casa', async () => {
    optOutTables([own('u2', 'descartada')])
    expect((await fetchBatchPlan('h1', 'b1')).data?.away).toEqual([])
  })
  it('las elecciones de otras comidas de esas fechas no cuentan', async () => {
    optOutTables([own('u2', 'sin', 'dinner')])
    expect((await fetchBatchPlan('h1', 'b1')).data?.away).toEqual([])
  })
  it.each([
    ['las dietas', () => diets.fetchDiets.mockResolvedValue(bad)],
    ['el detalle de la dieta', () => diets.fetchDiet.mockResolvedValue(bad)],
  ])('falla si no se pueden leer %s', async (_name, breakIt) => {
    optOutTables([own('u2', 'sin')])
    breakIt()
    expect((await fetchBatchPlan('h1', 'b1')).error?.message).toMatch(/cargar/)
  })

  it('falla con mensaje si falla cualquiera de las lecturas', async () => {
    from.mockImplementation(() => queryChain(bad))
    expect((await fetchBatchPlan('h1', 'b1')).error?.message).toMatch(/cargar/)
    from.mockImplementation((table: string) =>
      queryChain(table === 'cooking_batch_meals' ? ok([{ plan_date: '2026-11-08', meal: 'lunch' }]) : bad),
    )
    expect((await fetchBatchPlan('h1', 'b1')).error?.message).toMatch(/cargar/)
  })
})

describe('setAwayRange', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0))
  })
  afterEach(() => vi.useRealTimers())
  it('no guarda fechas pasadas', async () => {
    const chain = queryChain({ error: null })
    from.mockReturnValue(chain)
    expect((await setAwayRange('h1', ['2026-11-19', '2026-11-20'], ['u1'])).error?.message).toContain('de hoy en adelante')
    expect(from).not.toHaveBeenCalled()
  })
  it('no guarda más de 31 días ni ninguno', async () => {
    const many = Array.from({ length: 32 }, (_, index) => addDays('2026-11-20', index))
    expect((await setAwayRange('h1', many, ['u1'])).error?.message).toContain('1 a 31 días')
    expect((await setAwayRange('h1', [], ['u1'])).error?.message).toContain('1 a 31 días')
    expect(from).not.toHaveBeenCalled()
  })
  it('marca las cinco comidas sin pisar las que ya estaban y devuelve solo las nuevas', async () => {
    const chain = queryChain(ok([{ plan_date: '2026-11-24', meal: 'lunch', user_id: 'u1' }]))
    from.mockReturnValue(chain)
    const result = await setAwayRange('h1', ['2026-11-24', '2026-11-25'], ['u1', 'u2'])
    expect(result.data).toEqual([{ date: '2026-11-24', meal: 'lunch', userId: 'u1' }])
    expect(from).toHaveBeenCalledWith('plan_away')
    const [rows, options] = chain.upsert.mock.calls[0]
    expect(rows).toHaveLength(2 * 5 * 2)
    expect(rows[0]).toEqual({ household_id: 'h1', plan_date: '2026-11-24', meal: 'breakfast', user_id: 'u1' })
    expect(options).toEqual({ onConflict: 'household_id,plan_date,meal,user_id', ignoreDuplicates: true })
  })
  it('traduce el error al marcar', async () => {
    from.mockReturnValue(queryChain({ error: { message: 'plan_away_member_fkey' } }))
    expect((await setAwayRange('h1', ['2026-11-24'], ['u1'])).error?.message).toContain('ya no está')
  })
})

describe('ausencias a mano', () => {
  const entry = (date: string, meal: 'lunch' | 'dinner', userId = 'u1') => ({ date, meal, userId })

  it('las lee por páginas hasta que no quedan', async () => {
    const row = { plan_date: '2026-11-24', meal: 'lunch', user_id: 'u1' }
    const first = queryChain(ok(Array.from({ length: 1000 }, () => row)))
    const second = queryChain(ok([row]))
    from.mockReturnValueOnce(first).mockReturnValueOnce(second)
    expect((await fetchManualAway('h1', '2026-11-01')).data).toHaveLength(1001)
    expect(first.gte).toHaveBeenCalledWith('plan_date', '2026-11-01')
    expect(second.range).toHaveBeenCalledWith(1000, 1999)
  })
  it('falla al leer', async () => {
    from.mockReturnValue(queryChain(bad))
    expect((await fetchManualAway('h1', '2026-11-01')).error?.message).toMatch(/cargar/)
  })
  it('borra justo esas filas: un borrado por persona y mismas comidas', async () => {
    const chains: Chain[] = []
    from.mockImplementation(() => {
      chains.push(queryChain({ error: null }))
      return chains.at(-1)
    })
    const entries = [
      entry('2026-11-24', 'lunch'),
      entry('2026-11-24', 'dinner'),
      entry('2026-11-25', 'dinner'),
      entry('2026-11-25', 'lunch'),
      entry('2026-11-26', 'lunch'),
    ]
    expect((await removeAwayEntries('h1', entries)).error).toBeNull()
    expect(chains).toHaveLength(2)
    expect(chains[0].in).toHaveBeenCalledWith('plan_date', ['2026-11-24', '2026-11-25'])
    expect(chains[0].in).toHaveBeenCalledWith('meal', ['lunch', 'dinner'])
    expect(chains[1].in).toHaveBeenCalledWith('plan_date', ['2026-11-26'])
    expect(chains[1].in).toHaveBeenCalledWith('meal', ['lunch'])
    expect(chains[1].eq).toHaveBeenCalledWith('user_id', 'u1')
    expect(markPlanChanged).toHaveBeenCalled()
  })
  it('repone esas filas y no hace nada sin ellas', async () => {
    const chain = queryChain({ error: null })
    from.mockReturnValue(chain)
    expect((await addAwayEntries('h1', [])).error).toBeNull()
    expect(from).not.toHaveBeenCalled()
    expect((await addAwayEntries('h1', [entry('2026-11-24', 'lunch')])).error).toBeNull()
    expect(chain.upsert.mock.calls[0][0]).toEqual([
      { household_id: 'h1', plan_date: '2026-11-24', meal: 'lunch', user_id: 'u1' },
    ])
  })
  it('dice si no se puede borrar o reponer', async () => {
    from.mockReturnValue(queryChain({ error: { message: 'boom' } }))
    expect((await removeAwayEntries('h1', [entry('2026-11-24', 'lunch')])).error?.message).toContain('guardar')
    expect((await addAwayEntries('h1', [entry('2026-11-24', 'lunch')])).error?.message).toContain('guardar')
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
const { markPlanChanged } = vi.hoisted(() => ({ markPlanChanged: vi.fn() }))
vi.mock('@/lib/scheduleSignal', () => ({ markPlanChanged }))

import { ALREADY_CONFIRMED } from './catalogErrors'
import { buildMealDetail } from './mealDetail'
import { confirmMeal, fetchMealConfirmations, replaceMealConfirmation, resolveMeals, undoMealConfirmation } from './mealLogs'

type Chain = Record<string, ReturnType<typeof vi.fn>>

function queryChain(result: unknown): Chain {
  const chain: Chain = {}
  for (const method of ['select', 'eq', 'gte', 'lte']) chain[method] = vi.fn(() => chain)
  Object.assign(chain, { then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) })
  return chain
}

beforeEach(() => {
  from.mockReset()
  rpc.mockReset()
  markPlanChanged.mockReset()
})

describe('fetchMealConfirmations', () => {
  it('mapea filas, números y macros nulas; descarta faltas mal formadas', async () => {
    const chain = queryChain({
      data: [
        {
          plan_date: '2026-11-03',
          meal: 'lunch',
          missing: [{ food_id: 'f1', quantity: 30 }, { quantity: 5 }, 'x', { dish_id: 'd1', quantity: 0 }],
          meal_logs: [
            { user_id: 'u1', status: 'eaten', away_size: null, kcal: '640.0', protein_g: '52', carbs_g: '70', fat_g: '20' },
            { user_id: 'u2', status: 'away', away_size: 'normal', kcal: null, protein_g: null, carbs_g: null, fat_g: null },
          ],
        },
      ],
      error: null,
    })
    from.mockReturnValue(chain)
    const result = await fetchMealConfirmations('h1', '2026-11-03', '2026-11-03')
    expect(from).toHaveBeenCalledWith('meal_confirmations')
    expect(chain.gte).toHaveBeenCalledWith('plan_date', '2026-11-03')
    expect(result.data).toEqual([
      {
        date: '2026-11-03',
        meal: 'lunch',
        missing: [{ foodId: 'f1', dishId: null, quantity: 30 }],
        logs: [
          { userId: 'u1', status: 'eaten', awaySize: null, macros: { kcal: 640, protein: 52, carbs: 70, fat: 20 } },
          { userId: 'u2', status: 'away', awaySize: 'normal', macros: null },
        ],
      },
    ])
  })

  it('lee el detail guardado y descarta el que no vale', async () => {
    const detail = buildMealDetail({ mains: new Map([['i1', 100]]), lines: new Map(), other: [] })
    const log = { user_id: 'u1', status: 'adjusted', away_size: null, kcal: null, protein_g: null, carbs_g: null, fat_g: null }
    const chain = queryChain({
      data: [{ plan_date: 'd', meal: 'lunch', missing: [], meal_logs: [{ ...log, detail }, { ...log, user_id: 'u2', detail: 'basura' }] }],
      error: null,
    })
    from.mockReturnValue(chain)
    const [confirmation] = (await fetchMealConfirmations('h1', 'a', 'b')).data!
    expect(confirmation.logs[0].detail).toEqual(detail)
    expect(confirmation.logs[1].detail).toBeUndefined()
    expect(chain.select.mock.calls[0][0]).toContain('detail')
  })

  it('trae cada falta con su persona y trae quién comió de la olla', async () => {
    const missing = [
      { food_id: 'f1', quantity: 30.1, user_id: 'u1' },
      { food_id: 'f1', quantity: 20.2, user_id: 'u2' },
      { dish_id: 'd1', quantity: 1 },
    ]
    const log = { user_id: 'u1', status: 'eaten', away_size: null, kcal: null, protein_g: null, carbs_g: null, fat_g: null }
    const chain = queryChain({
      data: [{ plan_date: 'd', meal: 'lunch', missing, meal_logs: [{ ...log, from_pot: true }] }],
      error: null,
    })
    from.mockReturnValue(chain)
    const [confirmation] = (await fetchMealConfirmations('h1', 'a', 'b')).data!
    expect(confirmation.missing).toEqual([
      { foodId: 'f1', dishId: null, quantity: 30.1, userId: 'u1' },
      { foodId: 'f1', dishId: null, quantity: 20.2, userId: 'u2' },
      { foodId: null, dishId: 'd1', quantity: 1 },
    ])
    expect(confirmation.logs[0].fromPot).toBe(true)
    expect(chain.select.mock.calls[0][0]).toContain('from_pot')
  })

  it('devuelve un error en español si falla', async () => {
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    expect((await fetchMealConfirmations('h1', 'a', 'b')).error?.message).toMatch(/cargar/)
  })

  it('tolera un missing que no es una lista', async () => {
    from.mockReturnValue(queryChain({ data: [{ plan_date: 'd', meal: 'lunch', missing: null, meal_logs: [] }], error: null }))
    expect((await fetchMealConfirmations('h1', 'a', 'b')).data?.[0].missing).toEqual([])
  })
})

describe('confirmMeal', () => {
  const input = {
    date: '2026-11-03',
    meal: 'lunch' as const,
    logs: [
      { userId: 'u1', status: 'eaten' as const, awaySize: null, macros: { kcal: 600, protein: 50, carbs: 60, fat: 20 } },
      { userId: 'u2', status: 'away' as const, awaySize: 'light' as const, macros: null },
    ],
    lines: [{ foodId: 'f1', quantity: 180 }, { dishId: 'd1', quantity: 2 }],
    cooked: { dishId: 'd1', servings: 4, location: 'freezer' as const },
  }

  it('manda el payload en snake_case y devuelve lo que faltaba', async () => {
    rpc.mockResolvedValue({ data: [{ food_id: 'f1', quantity: 30 }], error: null })
    const result = await confirmMeal('h1', input)
    expect(rpc).toHaveBeenCalledWith('confirm_meal', {
      hid: 'h1',
      on_date: '2026-11-03',
      which_meal: 'lunch',
      people: [
        { user_id: 'u1', status: 'eaten', kcal: 600, protein: 50, carbs: 60, fat: 20 },
        { user_id: 'u2', status: 'away', away_size: 'light' },
      ],
      lines: [{ food_id: 'f1', quantity: 180 }, { dish_id: 'd1', quantity: 2 }],
      cooked: { dish_id: 'd1', servings: 4, location: 'freezer' },
      finished: [],
    })
    expect(result.data).toEqual([{ foodId: 'f1', dishId: null, quantity: 30 }])
  })

  it('manda el dueño de cada salida y quién comió de la olla', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    await confirmMeal('h1', {
      ...input,
      logs: [{ ...input.logs[0], fromPot: false }],
      lines: [
        { foodId: 'f1', quantity: 180, userId: 'u1' },
        { dishId: 'd1', quantity: 1, userId: 'u1' },
        { foodId: 'f2', quantity: 300, userId: null },
      ],
    })
    expect(rpc.mock.calls[0][1].people[0]).toMatchObject({ user_id: 'u1', from_pot: false })
    expect(rpc.mock.calls[0][1].lines).toEqual([
      { food_id: 'f1', quantity: 180, user_id: 'u1' },
      { dish_id: 'd1', quantity: 1, user_id: 'u1' },
      { food_id: 'f2', quantity: 300 },
    ])
  })

  it('sin tanda manda cooked null', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    await confirmMeal('h1', { ...input, cooked: null })
    expect(rpc.mock.calls[0][1].cooked).toBeNull()
  })

  it('traduce un error conocido', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'already_confirmed' } })
    expect((await confirmMeal('h1', input)).error?.message).toBe(ALREADY_CONFIRMED)
    expect(markPlanChanged).not.toHaveBeenCalled()
  })

  it('manda el detail de cada persona y los «Se acabó», y avisa de que el plan cambió', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    const detail = buildMealDetail({ mains: new Map([['i1', 100]]), lines: new Map(), other: [] })
    await confirmMeal('h1', { ...input, logs: [{ ...input.logs[0], detail }], finished: ['f9'] })
    expect(rpc.mock.calls[0][1].people[0].detail).toEqual(detail)
    expect(rpc.mock.calls[0][1].finished).toEqual(['f9'])
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })
})

describe('estimación de una comida fuera o libre', () => {
  it('manda el texto y el origen con el registro', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    const macros = { kcal: 1640, protein: 68, carbs: 142, fat: 86 }
    await confirmMeal('h1', {
      date: '2026-11-03',
      meal: 'lunch',
      logs: [
        { userId: 'u1', status: 'away', awaySize: 'normal', macros, estimate: { text: 'Menú del día', source: 'google' } },
        { userId: 'u2', status: 'free', awaySize: 'normal', macros, estimate: { text: null, source: 'manual' } },
      ],
      lines: [],
      cooked: null,
    })
    const { people } = rpc.mock.calls[0][1]
    expect(people[0]).toMatchObject({ estimate_text: 'Menú del día', estimate_source: 'google' })
    expect(people[1]).toMatchObject({ estimate_source: 'manual' })
    expect(people[1]).not.toHaveProperty('estimate_text')
  })

  it('sin estimación no manda esas claves', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    await confirmMeal('h1', { date: 'd', meal: 'lunch', logs: [{ userId: 'u1', status: 'away', awaySize: 'light', macros: null }], lines: [], cooked: null })
    expect(rpc.mock.calls[0][1].people[0]).not.toHaveProperty('estimate_source')
  })

  it('lee las columnas nuevas', async () => {
    const base = { away_size: 'normal', kcal: 1000, protein_g: 40, carbs_g: 100, fat_g: 30 }
    from.mockReturnValue(
      queryChain({
        data: [
          {
            plan_date: 'd',
            meal: 'lunch',
            missing: [],
            meal_logs: [
              { ...base, user_id: 'u1', status: 'away', estimate_text: 'Pizza', estimate_source: 'gemini_app' },
              { ...base, user_id: 'u2', status: 'away', estimate_text: null, estimate_source: null },
            ],
          },
        ],
        error: null,
      }),
    )
    const [confirmation] = (await fetchMealConfirmations('h1', 'a', 'b')).data!
    expect(confirmation.logs[0].estimate).toEqual({ text: 'Pizza', source: 'gemini_app' })
    expect(confirmation.logs[1].estimate).toBeUndefined()
  })
})

describe('replaceMealConfirmation', () => {
  const input = {
    date: '2026-11-03',
    meal: 'lunch' as const,
    logs: [{ userId: 'u1', status: 'adjusted' as const, awaySize: null, macros: null }],
    lines: [{ foodId: 'f1', quantity: 100, userId: 'u1' }],
    cooked: null,
  }

  it('llama a replace_meal_confirmation con el mismo payload que confirmar', async () => {
    rpc.mockResolvedValue({ data: [{ food_id: 'f1', quantity: 10 }], error: null })
    const result = await replaceMealConfirmation('h1', input)
    expect(rpc).toHaveBeenCalledWith('replace_meal_confirmation', {
      hid: 'h1',
      on_date: '2026-11-03',
      which_meal: 'lunch',
      people: [{ user_id: 'u1', status: 'adjusted' }],
      lines: [{ food_id: 'f1', quantity: 100, user_id: 'u1' }],
      cooked: null,
      finished: [],
    })
    expect(result.data).toEqual([{ foodId: 'f1', dishId: null, quantity: 10 }])
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })

  it('traduce confirmation_changed y no avisa', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'confirmation_changed' } })
    expect((await replaceMealConfirmation('h1', input)).error?.message).toMatch(/Stock/)
    expect(markPlanChanged).not.toHaveBeenCalled()
  })
})

describe('undoMealConfirmation', () => {
  it('llama a la RPC', async () => {
    rpc.mockResolvedValue({ error: null })
    expect((await undoMealConfirmation('h1', '2026-11-03', 'lunch', 'u2')).error).toBeNull()
    expect(rpc).toHaveBeenCalledWith('undo_meal_confirmation', { hid: 'h1', on_date: '2026-11-03', which_meal: 'lunch', person: 'u2' })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })

  it('traduce confirmation_changed', async () => {
    rpc.mockResolvedValue({ error: { message: 'confirmation_changed' } })
    expect((await undoMealConfirmation('h1', 'a', 'lunch', 'u1')).error?.message).toMatch(/Stock/)
  })
})

describe('resolveMeals', () => {
  const meals = [
    {
      date: '2026-11-04',
      meal: 'lunch' as const,
      logs: [
        { userId: 'u1', status: 'away' as const, awaySize: 'normal' as const, macros: { kcal: 600, protein: 50, carbs: 60, fat: 20 } },
        { userId: 'u2', status: 'away' as const, awaySize: 'normal' as const, macros: null },
      ],
    },
    { date: '2026-11-04', meal: 'dinner' as const, logs: [{ userId: 'u1', status: 'unrecorded' as const, awaySize: null, macros: null }] },
  ]

  it('manda todas las comidas en una sola llamada y devuelve los recuentos', async () => {
    rpc.mockResolvedValue({ data: { resolved: 2, already: 1 }, error: null })
    const result = await resolveMeals('h1', meals)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('resolve_meals', {
      hid: 'h1',
      meals: [
        {
          date: '2026-11-04',
          meal: 'lunch',
          people: [
            { user_id: 'u1', status: 'away', away_size: 'normal', kcal: 600, protein: 50, carbs: 60, fat: 20 },
            { user_id: 'u2', status: 'away', away_size: 'normal' },
          ],
        },
        { date: '2026-11-04', meal: 'dinner', people: [{ user_id: 'u1', status: 'unrecorded' }] },
      ],
    })
    expect(result.data).toEqual({ resolved: 2, already: 1 })
  })

  it('traduce invalid_range', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'invalid_range' } })
    expect((await resolveMeals('h1', meals)).error?.message).toContain('ese rango')
  })

  it('una respuesta vacía cuenta cero', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    expect((await resolveMeals('h1', meals)).data).toEqual({ resolved: 0, already: 0 })
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, markPlanChanged } = vi.hoisted(() => ({ from: vi.fn(), markPlanChanged: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from } }))
vi.mock('@/lib/scheduleSignal', () => ({ markPlanChanged }))

import { addMealAddition, fetchMealAdditions, moveMealAddition, removeMealAddition, setAdditionGrams, SHAKE_TAKEN, withoutId } from './mealAdditions'

// Cada llamada a `from` consume el siguiente resultado; todos los métodos devuelven la misma cadena.
function chainOf(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'insert', 'update', 'delete', 'eq', 'gte', 'lte', 'single']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}
const queue = (...results: unknown[]) => {
  const chains = results.map(chainOf)
  chains.forEach((chain) => from.mockReturnValueOnce(chain))
  return chains
}

const row = { id: 'a1', plan_date: '2026-12-05', meal: 'snack', user_id: 'u1', food_id: 'f-whey', grams: '30', kind: 'shake', proposed: false, replaces_meal: null }
const input = { date: '2026-12-05', meal: 'snack', userId: 'u1', foodId: 'f-whey', grams: 30, kind: 'shake' } as const
const addition = { id: 'a1', ...input, proposed: false, replacesMeal: null }

beforeEach(() => {
  from.mockReset()
  markPlanChanged.mockReset()
})

describe('fetchMealAdditions', () => {
  it('devuelve lo añadido del rango con los gramos como número', async () => {
    queue({ data: [row], error: null })
    expect(await fetchMealAdditions('h1', '2026-12-05', '2026-12-05')).toEqual({ data: [addition], error: null })
    expect(from).toHaveBeenCalledWith('meal_additions')
  })

  it('un fallo de la base es un fallo de carga', async () => {
    queue({ data: null, error: { code: 'x', message: 'boom' } })
    expect((await fetchMealAdditions('h1', '2026-12-05', '2026-12-05')).error).not.toBeNull()
  })
})

describe('addMealAddition', () => {
  it('inserta y avisa de que el plan cambió', async () => {
    const [chain] = queue({ data: row, error: null })
    expect(await addMealAddition('h1', input)).toEqual({ data: addition, error: null })
    expect(chain.insert).toHaveBeenCalledWith({
      household_id: 'h1',
      plan_date: '2026-12-05',
      meal: 'snack',
      user_id: 'u1',
      food_id: 'f-whey',
      grams: 30,
      kind: 'shake',
      proposed: false,
      replaces_meal: null,
    })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })

  it('un segundo batido ese día se rechaza con su mensaje', async () => {
    queue({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "meal_additions_one_shake"' } })
    expect(await addMealAddition('h1', input)).toEqual({ data: null, error: { message: SHAKE_TAKEN } })
    expect(markPlanChanged).not.toHaveBeenCalled()
  })

  it('el mismo alimento otra vez en la comida suma los gramos al que ya hay', async () => {
    const pavo = { ...row, id: 'a2', food_id: 'f-pavo', grams: '40', kind: 'protein' }
    const [, , update] = queue(
      { data: null, error: { code: '23505', message: 'violates unique constraint "meal_additions_one_food"' } },
      { data: pavo, error: null },
      { data: { ...pavo, grams: '60' }, error: null },
    )
    const result = await addMealAddition('h1', { ...input, foodId: 'f-pavo', grams: 20, kind: 'protein' })
    expect(result.data?.grams).toBe(60)
    expect(update.update).toHaveBeenCalledWith({ grams: 60 })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })

  it('si no encuentra el existente, falla', async () => {
    queue({ data: null, error: { code: '23505', message: '"meal_additions_one_food"' } }, { data: null, error: { message: 'x' } })
    expect((await addMealAddition('h1', { ...input, kind: 'protein' })).error).not.toBeNull()
  })

  it('el mismo batido otra vez en la comida no suma dosis: es el segundo del día', async () => {
    queue({ data: null, error: { code: '23505', message: 'violates unique constraint "meal_additions_one_food"' } })
    expect(await addMealAddition('h1', input)).toEqual({ data: null, error: { message: SHAKE_TAKEN } })
  })

  it('un error cualquiera es un fallo de guardado', async () => {
    queue({ data: null, error: { code: '42501', message: 'denied' } })
    expect((await addMealAddition('h1', input)).data).toBeNull()
  })
})

it('withoutId deja lo que se vuelve a escribir al deshacer', () => {
  expect(withoutId(addition)).toEqual({ ...input, proposed: false, replacesMeal: null })
})

describe('setAdditionGrams y removeMealAddition', () => {
  it('cambian la fila y avisan al plan', async () => {
    queue({ data: { ...row, grams: '45' }, error: null }, { data: null, error: null })
    expect((await setAdditionGrams('h1', 'a1', 45)).data?.grams).toBe(45)
    expect(await removeMealAddition('h1', 'a1')).toEqual({ data: null, error: null })
    expect(markPlanChanged).toHaveBeenCalledTimes(2)
  })

  it('un fallo no avisa', async () => {
    queue({ data: null, error: { message: 'x' } }, { data: null, error: { message: 'x' } })
    expect((await setAdditionGrams('h1', 'a1', 45)).error).not.toBeNull()
    expect((await removeMealAddition('h1', 'a1')).error).not.toBeNull()
    expect(markPlanChanged).not.toHaveBeenCalled()
  })
})

describe('moveMealAddition', () => {
  it('cambia solo la comida y avisa al plan', async () => {
    const [chain] = queue({ data: { ...row, meal: 'mid_morning' }, error: null })
    expect((await moveMealAddition('h1', 'a1', 'mid_morning')).data?.meal).toBe('mid_morning')
    expect(chain.update).toHaveBeenCalledWith({ meal: 'mid_morning' })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })

  it('si el alimento ya está en la comida de destino, avisa de que ya hay un batido', async () => {
    queue({ data: null, error: { code: '23505', message: 'violates unique constraint "meal_additions_one_food"' } })
    expect(await moveMealAddition('h1', 'a1', 'snack')).toEqual({ data: null, error: { message: SHAKE_TAKEN } })
  })

  it('otro fallo no avisa al plan', async () => {
    queue({ data: null, error: { message: 'x' } })
    expect((await moveMealAddition('h1', 'a1', 'snack')).error).not.toBeNull()
    expect(markPlanChanged).not.toHaveBeenCalled()
  })
})

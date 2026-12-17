import { beforeEach, describe, expect, it, vi } from 'vitest'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke } } }))

import { estimateMeal, ESTIMATE_FAILED } from './mealEstimate'

const macros = { kcal: 900, protein: 40, carbs: 90, fat: 35 }

beforeEach(() => {
  invoke.mockReset()
})

describe('estimateMeal', () => {
  it('llama a la función con hogar, comida y texto, y devuelve las cifras', async () => {
    invoke.mockResolvedValue({ data: { macros }, error: null })
    const result = await estimateMeal('h1', 'lunch', 'Menú del día')
    expect(invoke).toHaveBeenCalledWith('meal-estimate', { body: { householdId: 'h1', meal: 'lunch', text: 'Menú del día' } })
    expect(result).toEqual({ data: { macros }, error: null })
  })
  it.each([
    ['error de la función', { data: null, error: { message: 'x' } }],
    ['respuesta sin cifras', { data: { macros: { kcal: 0, protein: 0, carbs: 0, fat: 0 } }, error: null }],
    ['respuesta rara', { data: { nada: 1 }, error: null }],
    ['sin datos', { data: null, error: null }],
  ])('%s: el mismo aviso en español', async (_caso, answer) => {
    invoke.mockResolvedValue(answer)
    expect((await estimateMeal('h1', 'lunch', 'x')).error?.message).toBe(ESTIMATE_FAILED)
  })
  it('si la llamada revienta, también', async () => {
    invoke.mockImplementation(async () => {
      throw new Error('red')
    })
    expect((await estimateMeal('h1', 'lunch', 'x')).error?.message).toBe(ESTIMATE_FAILED)
  })
})

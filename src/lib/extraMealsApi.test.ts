import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
const { markPlanChanged } = vi.hoisted(() => ({ markPlanChanged: vi.fn() }))
vi.mock('@/lib/scheduleSignal', () => ({ markPlanChanged }))

import { ALREADY_CONFIRMED, DELETE_FAILED, LOAD_FAILED, NOT_FOUND, SAVE_FAILED } from './catalogErrors'
import type { ExtraMealInput } from './extraMeals'
import {
  EXTRA_CONFIRM_FAILED,
  EXTRA_FUTURE,
  EXTRA_INVALID,
  EXTRA_LOCKED,
  confirmExtraMeal,
  deleteExtraMeal,
  fetchExtraMeals,
  personPayload,
  saveExtraMeal,
  undoExtraMeal,
} from './extraMealsApi'

type Chain = Record<string, ReturnType<typeof vi.fn>>

function queryChain(result: unknown): Chain {
  const chain: Chain = {}
  for (const method of ['select', 'eq', 'gte', 'lte', 'order']) chain[method] = vi.fn(() => chain)
  Object.assign(chain, { then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) })
  return chain
}

beforeEach(() => {
  from.mockReset()
  rpc.mockReset()
  markPlanChanged.mockReset()
})

const TODAY = '2026-11-03'
const MACROS = { kcal: 300, protein: 20, carbs: 30, fat: 10 }
const input = (extra: Partial<ExtraMealInput> = {}): ExtraMealInput => ({
  id: null,
  date: TODAY,
  time: '17:30',
  name: 'Cumple',
  away: false,
  people: [{ userId: 'u1', source: 'foods', items: [{ foodId: 'f1', grams: 150 }], macros: MACROS }],
  ...extra,
})

describe('fetchExtraMeals', () => {
  it('pide el rango con el embed y mapea las filas', async () => {
    const chain = queryChain({
      data: [{ id: 'e1', plan_date: TODAY, meal_time: '17:30:00', name: null, away: false, created_by: 'u1', extra_meal_people: [] }],
      error: null,
    })
    from.mockReturnValue(chain)
    const result = await fetchExtraMeals('h1', TODAY, '2026-11-09')
    expect(from).toHaveBeenCalledWith('extra_meals')
    expect(chain.select.mock.calls[0][0]).toContain('extra_meal_people(')
    expect(chain.select.mock.calls[0][0]).toContain('extra_meal_items(food_id, grams)')
    expect(chain.eq).toHaveBeenCalledWith('household_id', 'h1')
    expect(chain.gte).toHaveBeenCalledWith('plan_date', TODAY)
    expect(chain.lte).toHaveBeenCalledWith('plan_date', '2026-11-09')
    expect(result.data).toEqual([{ id: 'e1', date: TODAY, time: '17:30', name: null, away: false, createdBy: 'u1', people: [] }])
  })

  it('un fallo da el mensaje de carga', async () => {
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    expect(await fetchExtraMeals('h1', TODAY, TODAY)).toEqual({ data: null, error: { message: LOAD_FAILED } })
  })
})

describe('personPayload', () => {
  it('alimentos: líneas y macros en la persona', () => {
    expect(personPayload(input().people[0])).toEqual({
      user_id: 'u1',
      source: 'foods',
      items: [{ food_id: 'f1', grams: 150 }],
      kcal: 300,
      protein_g: 20,
      carbs_g: 30,
      fat_g: 10,
    })
  })

  it('alimentos sin macros calculables no los manda', () => {
    expect(personPayload({ userId: 'u1', source: 'foods', items: [{ foodId: 'f1', grams: 1 }], macros: null })).toEqual({
      user_id: 'u1', source: 'foods', items: [{ food_id: 'f1', grams: 1 }],
    })
  })

  it('estimación: todo dentro de `estimate`, sin macros sueltos ni items', () => {
    const payload = personPayload({ userId: 'u2', source: 'estimate', estimate: { text: 'Pizza', source: 'sizes' }, macros: MACROS })
    expect(payload).toEqual({
      user_id: 'u2',
      source: 'estimate',
      estimate: { text: 'Pizza', source: 'sizes', kcal: 300, protein_g: 20, carbs_g: 30, fat_g: 10 },
    })
    expect(payload).not.toHaveProperty('items')
    expect(payload).not.toHaveProperty('kcal')
  })

  it('estimación sin texto no manda `text`', () => {
    const payload = personPayload({ userId: 'u2', source: 'estimate', estimate: { text: null, source: 'manual' }, macros: MACROS })
    expect(payload).toMatchObject({ estimate: { source: 'manual' } })
    expect((payload as { estimate: object }).estimate).not.toHaveProperty('text')
  })
})

describe('saveExtraMeal', () => {
  it('hoy o futura: solo guarda, con los nombres exactos de la RPC', async () => {
    rpc.mockResolvedValue({ data: 'new-id', error: null })
    const result = await saveExtraMeal('h1', input(), TODAY)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('save_extra_meal', {
      hid: 'h1',
      extra_id: null,
      on_date: TODAY,
      at_time: '17:30',
      extra_name: 'Cumple',
      is_away: false,
      people: [personPayload(input().people[0])],
    })
    expect(result).toEqual({ data: { id: 'new-id', missing: [], confirmed: false, confirmError: null }, error: null })
  })

  it('editar manda el id y un nombre vacío va como null', async () => {
    rpc.mockResolvedValue({ data: 'e1', error: null })
    await saveExtraMeal('h1', input({ id: 'e1', name: null, date: '2026-11-10' }), TODAY)
    expect(rpc.mock.calls[0][1]).toMatchObject({ extra_id: 'e1', extra_name: null, on_date: '2026-11-10' })
  })

  it('fecha pasada: guarda y confirma a continuación (una sola acción) y devuelve las faltas', async () => {
    rpc.mockResolvedValueOnce({ data: 'e9', error: null })
    rpc.mockResolvedValueOnce({ data: [{ food_id: 'f1', quantity: 30, user_id: 'u1' }, { quantity: 2 }], error: null })
    const result = await saveExtraMeal('h1', input({ date: '2026-11-02' }), TODAY)
    expect(rpc.mock.calls.map((call) => call[0])).toEqual(['save_extra_meal', 'confirm_extra_meal'])
    expect(rpc.mock.calls[1][1]).toEqual({ hid: 'h1', extra_id: 'e9' })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
    expect(result.data).toEqual({ id: 'e9', missing: [{ foodId: 'f1', quantity: 30, userId: 'u1' }], confirmed: true, confirmError: null })
  })

  it('si falla la confirmación posterior, queda guardada y lo dice', async () => {
    rpc.mockResolvedValueOnce({ data: 'e9', error: null })
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    const result = await saveExtraMeal('h1', input({ date: '2026-11-02' }), TODAY)
    expect(result).toEqual({ data: { id: 'e9', missing: [], confirmed: false, confirmError: EXTRA_CONFIRM_FAILED }, error: null })
  })

  it('mapea los errores a español', async () => {
    const cases: Array<[string, string]> = [
      ['invalid_extra', EXTRA_INVALID],
      ['already_confirmed', EXTRA_LOCKED],
      ['not_found', NOT_FOUND],
      ['boom', SAVE_FAILED],
    ]
    for (const [message, text] of cases) {
      rpc.mockResolvedValueOnce({ data: null, error: { message } })
      expect(await saveExtraMeal('h1', input(), TODAY)).toEqual({ data: null, error: { message: text } })
    }
    expect(rpc).toHaveBeenCalledTimes(cases.length)
  })

  it('no confirma si el guardado falla', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'invalid_extra' } })
    await saveExtraMeal('h1', input({ date: '2026-11-02' }), TODAY)
    expect(rpc).toHaveBeenCalledTimes(1)
  })
})

describe('confirmExtraMeal', () => {
  it('a una persona manda `person`; a todas, lo omite', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    await confirmExtraMeal('h1', 'e1', 'u2')
    await confirmExtraMeal('h1', 'e1')
    expect(rpc.mock.calls[0]).toEqual(['confirm_extra_meal', { hid: 'h1', extra_id: 'e1', person: 'u2' }])
    expect(rpc.mock.calls[1]).toEqual(['confirm_extra_meal', { hid: 'h1', extra_id: 'e1' }])
    expect(markPlanChanged).toHaveBeenCalledTimes(2)
  })

  it('errores: future, ya confirmada, no existe', async () => {
    const cases: Array<[string, string]> = [
      ['future', EXTRA_FUTURE],
      ['already_confirmed', ALREADY_CONFIRMED],
      ['not_found', NOT_FOUND],
    ]
    for (const [message, text] of cases) {
      rpc.mockResolvedValueOnce({ data: null, error: { message } })
      expect(await confirmExtraMeal('h1', 'e1')).toEqual({ data: null, error: { message: text } })
    }
    expect(markPlanChanged).not.toHaveBeenCalled()
  })
})

describe('undoExtraMeal y deleteExtraMeal', () => {
  it('deshacer llama a la RPC con la persona y avisa del cambio', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    expect(await undoExtraMeal('h1', 'e1', 'u1')).toEqual({ data: null, error: null })
    expect(rpc).toHaveBeenCalledWith('undo_extra_meal', { hid: 'h1', extra_id: 'e1', person: 'u1' })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })

  it('deshacer con el stock ya tocado da el texto de confirmation_changed', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'confirmation_changed' } })
    const result = await undoExtraMeal('h1', 'e1', 'u1')
    expect(result.error?.message).toContain('stock')
  })

  it('borrar llama a la RPC y, si falla, usa el texto de borrado', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null })
    expect(await deleteExtraMeal('h1', 'e1')).toEqual({ data: null, error: null })
    expect(rpc).toHaveBeenCalledWith('delete_extra_meal', { hid: 'h1', extra_id: 'e1' })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    expect(await deleteExtraMeal('h1', 'e1')).toEqual({ data: null, error: { message: DELETE_FAILED } })
  })
})

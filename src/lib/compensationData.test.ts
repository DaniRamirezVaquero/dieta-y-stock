import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchCompensations, markCompensationShown, saveCompensation } from '@/lib/compensationData'
import { onPlanChanged } from '@/lib/scheduleSignal'

const db = vi.hoisted(() => ({ rows: vi.fn(), rpc: vi.fn(), upsert: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ gte: () => ({ lte: db.rows }) }) }),
      upsert: db.upsert,
    }),
    rpc: db.rpc,
  },
}))

const meal = { meal: 'dinner', optionId: 'o1', dropped: false }
const line = { ingredientId: 'i1', foodId: 'f1', grams: 40, units: null }
const macros = { kcal: 1, protein: 1, carbs: 1, fat: 1 }
const compensation = {
  targetKcal: 1900,
  thresholdPct: 15,
  forecastKcal: 2600,
  afterKcal: 2300,
  meals: [{ ...meal, lines: [{ ...line, fromGrams: 90 }], before: macros, after: macros }],
}
const row = { user_id: 'u1', plan_date: '2027-01-10', shown_at: 'x', choice: 'accepted', compensation }

beforeEach(() => {
  db.rows.mockReset().mockResolvedValue({ data: [row], error: null })
  db.rpc.mockReset().mockResolvedValue({
    data: [
      { user_id: 'u2', plan_date: '2027-01-10', meal: 'dinner', option_id: 'o1', dropped: false, lines: [line] },
      { user_id: 'u2', plan_date: '2027-01-10', meal: 'raro', option_id: 'o1', dropped: false, lines: [] },
    ],
    error: null,
  })
  db.upsert.mockReset().mockResolvedValue({ error: null })
})

describe('fetchCompensations', () => {
  it('junta lo propio con las cantidades de las demás personas', async () => {
    const { data } = await fetchCompensations('h', '2027-01-10', '2027-01-10')
    expect(data!.records[0]).toMatchObject({ userId: 'u1', choice: 'accepted' })
    expect(data!.lightenings.map((item) => [item.userId, item.meals.length])).toEqual([['u1', 1], ['u2', 1]])
    expect(db.rpc).toHaveBeenCalledWith('lightened_meals', expect.anything(), { get: true })
  })

  it('ignora un dato guardado que no encaja', async () => {
    db.rows.mockResolvedValue({ data: [{ ...row, choice: 'otra', compensation: { meals: 1 } }], error: null })
    const { data } = await fetchCompensations('h', '2027-01-10', '2027-01-10')
    expect(data!.records[0]).toMatchObject({ choice: null, compensation: null })
  })

  it('falla si no puede leer: no se apunta nada con las cantidades originales', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await fetchCompensations('h', 'a', 'b')).error).not.toBeNull()
    db.rows.mockRejectedValue(new Error('sin red'))
    expect((await fetchCompensations('h', 'a', 'b')).error).not.toBeNull()
  })
})

describe('guardar', () => {
  it('aceptar avisa de que el plan ha cambiado; rechazar y enseñar, no', async () => {
    const changed = vi.fn()
    const off = onPlanChanged(changed)
    await saveCompensation('h', 'u1', '2027-01-10', { choice: 'rejected' })
    await markCompensationShown('h', 'u1', '2027-01-10')
    expect(changed).not.toHaveBeenCalled()
    await saveCompensation('h', 'u1', '2027-01-10', { choice: null, compensation: null })
    expect(changed).toHaveBeenCalledTimes(1)
    off()
  })

  it('devuelve el fallo', async () => {
    db.upsert.mockResolvedValue({ error: { message: 'x' } })
    expect((await saveCompensation('h', 'u1', 'd', { choice: 'rejected' })).error).not.toBeNull()
    expect((await markCompensationShown('h', 'u1', 'd')).error).not.toBeNull()
  })
})

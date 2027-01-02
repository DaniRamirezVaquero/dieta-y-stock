import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MEAL_ORDER } from '@/lib/dietLabels'
import type { AwayRule } from '@/lib/planAwayRules'
import type { PlanWeek } from '@/lib/planWeek'
import { DANIEL, DAY, LAURA, dayData } from '@/test/dayData'
import { awayRule, markAway, unmarkAway } from './tools/awayWrite'
import type { AwayData } from './tools/planAwayData'
import { readPlanOrganization } from './tools/planOrganization'
import { withResync } from './tools/planResync'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const emptyWeek: PlanWeek = {
  monday: '2026-11-02',
  days: [],
  diets: [],
  records: { choices: [], personChoices: [], away: [], batches: [] },
  people: [],
  dishes: new Map(),
}
const OWNER = { userId: 'u1', householdId: 'h1' }
const OTHER = { userId: 'u2', householdId: 'h1' }
// DAY es martes.
const NOW = new Date(`${DAY}T16:00:00`)

const data = (extra: Partial<AwayData> = {}): AwayData => ({
  members: [DANIEL, LAURA],
  manual: [],
  away: [],
  rules: [],
  confirmations: [],
  ...extra,
})
const load = (extra: Partial<AwayData> = {}) => async () => data(extra)
const sent = () => rpc.mock.calls[0][1] as { is_away: boolean; entries: Array<Record<string, unknown>> }
const rule = (over: Partial<AwayRule> = {}): AwayRule => ({
  id: 'r1',
  userId: 'u1',
  meal: 'dinner',
  weekdays: [2],
  startsOn: '2026-10-01',
  endsOn: null,
  ...over,
})
const dinner = { date: DAY, meal: 'dinner' as const, userId: 'u1' }

beforeEach(() => {
  rpc.mockReset()
  // La base devuelve como cambiado todo lo que se le pide.
  rpc.mockImplementation(async (name: string, args: { entries?: unknown }) => ({
    data: name === 'mcp_away_rule' ? { id: 'nueva', action: 'created' } : args.entries,
    error: null,
  }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('marcar fuera', () => {
  it('sin comidas marca los días enteros de quien se diga', async () => {
    const out = await markAway(OWNER, { quien: 'casa', desde: DAY, hasta: '2026-11-04' }, NOW, load())
    expect(out.hecho).toBe(true)
    expect(sent().is_away).toBe(true)
    expect(sent().entries).toHaveLength(2 * MEAL_ORDER.length * 2)
    expect(out.detalle).toMatchObject({ quien: ['Daniel', 'Laura'] })
  })

  it('con comidas salta las registradas y las que ya estaban, y usa la regla anulada', async () => {
    const out = await markAway(
      OWNER,
      { comidas: ['breakfast', 'lunch', 'dinner'] },
      NOW,
      load({
        away: [{ ...dinner, meal: 'lunch' }],
        rules: [rule()],
        confirmations: [
          { date: DAY, meal: 'breakfast', missing: [], logs: [{ userId: 'u1', status: 'eaten', awaySize: null, macros: null }] },
        ],
      }),
    )
    expect(sent().entries).toEqual([{ plan_date: DAY, meal: 'dinner', user_id: 'u1', by_rule: true }])
    expect(out.detalle).toMatchObject({
      entradas: [{ fecha: DAY, comida: 'cena', quien: 'yo', tipo: 'regla' }],
      sin_marcar: [expect.stringContaining('registrada'), expect.stringContaining('ya estaba fuera')],
    })
  })

  it('no toca días pasados ni más de 31 días', async () => {
    expect(await markAway(OWNER, { desde: '2026-11-02' }, NOW, load())).toMatchObject({ hecho: false })
    expect(await markAway(OWNER, { desde: DAY, hasta: '2026-12-31' }, NOW, load())).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('deshace con las entradas devueltas', async () => {
    await unmarkAway(OWNER, { entradas: [{ fecha: DAY, comida: 'cena', quien: 'otra', tipo: 'regla' }] }, NOW, load())
    expect(sent()).toMatchObject({ is_away: false, entries: [{ plan_date: DAY, meal: 'dinner', user_id: 'u2', by_rule: true }] })
  })
})

describe('quitar fuera', () => {
  it('días enteros quita solo lo marcado a mano y avisa de lo que sigue por regla', async () => {
    const lunch = { ...dinner, meal: 'lunch' as const }
    const out = await unmarkAway(OWNER, {}, NOW, load({ manual: [lunch], away: [lunch, dinner], rules: [rule()] }))
    expect(sent().entries).toEqual([{ plan_date: DAY, meal: 'lunch', user_id: 'u1', by_rule: false }])
    expect(out.detalle).toMatchObject({ sigue_fuera_por_regla: [expect.stringContaining('cena')] })
  })

  it('una comida concreta anula la regla ese día', async () => {
    await unmarkAway(OWNER, { comidas: ['dinner'] }, NOW, load({ away: [dinner], rules: [rule()] }))
    expect(sent().entries).toEqual([{ plan_date: DAY, meal: 'dinner', user_id: 'u1', by_rule: true }])
  })

  it('si no hay nada marcado no escribe', async () => {
    expect(await unmarkAway(OWNER, { comidas: ['dinner'] }, NOW, load())).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('regla semanal', () => {
  it('crea la mía y no repite una igual', async () => {
    const input = { accion: 'crear' as const, comida: 'lunch' as const, dias: [1] }
    expect(await awayRule(OWNER, input, NOW, load())).toMatchObject({ hecho: true, detalle: { id: 'nueva' } })
    rpc.mockClear()
    const same = rule({ meal: 'lunch', weekdays: [1], startsOn: DAY })
    expect(await awayRule(OWNER, input, NOW, load({ rules: [same] }))).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('quien no es admin no toca las de la otra persona', async () => {
    const input = { accion: 'crear' as const, quien: 'otra' as const, comida: 'lunch' as const, dias: [1] }
    expect(await awayRule(OTHER, input, NOW, load())).toMatchObject({ hecho: false })
    expect(await awayRule(OTHER, { accion: 'quitar', id: 'r1' }, NOW, load({ rules: [rule()] }))).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('valida como el formulario', async () => {
    const out = await awayRule(OWNER, { accion: 'crear', comida: 'lunch', dias: [] }, NOW, load())
    expect(out).toMatchObject({ hecho: false, motivo: 'Elige al menos un día.' })
  })
})

describe('organización del plan', () => {
  it('da tramos, comidas sueltas y reglas, sin nada registrado por la otra persona', async () => {
    const whole = MEAL_ORDER.map((meal) => ({ date: DAY, meal, userId: 'u2' }))
    const out = await readPlanOrganization(
      OWNER,
      {},
      DAY,
      load({
        manual: [...whole, dinner],
        rules: [rule()],
        confirmations: [
          {
            date: DAY,
            meal: 'lunch',
            missing: [],
            logs: [{ userId: 'u2', status: 'away', awaySize: 'SECRETO' as never, macros: { kcal: 98765, protein: 1, carbs: 1, fat: 1 } }],
          },
        ],
      }),
      async () => dayData().diets.map((summary) => dayData().dietsById.get(summary.id)!),
      async () => emptyWeek,
      async () => [],
    )
    expect(out.ausencias_marcadas.tramos).toEqual([expect.objectContaining({ quien: 'otra', desde: DAY, hasta: DAY })])
    expect(out.ausencias_marcadas.comidas_sueltas).toEqual([expect.objectContaining({ quien: 'yo', comida: 'Cena' })])
    expect(out.reglas_semanales).toEqual([expect.objectContaining({ id: 'r1', quien: 'yo' })])
    expect(JSON.stringify(out)).not.toMatch(/SECRETO|98765/)
  })
})

describe('tras escribir', () => {
  it('avisa si no se pudo volver a subir el plan', async () => {
    const done = Promise.resolve({ hecho: true, detalle: {} })
    const out = await withResync(OWNER, NOW, done, async () => false)
    expect(out.detalle).toHaveProperty('aviso_sincronizacion')
    const resync = vi.fn()
    await withResync(OWNER, NOW, Promise.resolve({ hecho: false }), resync)
    expect(resync).not.toHaveBeenCalled()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CompensationRecord } from '@/lib/compensationRecord'
import type { MealAddition } from '@/lib/mealAdditions'
import type { MealConfirmation } from '@/lib/mealLogs'
import { success } from '@/lib/result'
import type { DayData } from '@/lib/today'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { buildDayView } from '@/lib/dayView'
import { lightenDay, readLighten } from './tools/lightenDay'
import { resyncWith } from './tools/planResync'
import { changeShake, shakeOut } from './tools/shakeWrite'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('./writeClient', () => ({ writeRpc: vi.fn() }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const NOW = new Date(`${DAY}T08:00:00`)
const SHAKY = { ...DANIEL_PROFILE, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeMeal: 'snack' as const, proteinGPerKg: 3.5 }
const profiles = [SHAKY, LAURA_PROFILE]

const save = vi.fn()
const resync = vi.fn()
const deps = (data: DayData) => ({ loadDay: async () => success(data), save, resync })

beforeEach(() => {
  save.mockReset().mockResolvedValue({ error: null })
  resync.mockReset().mockResolvedValue(true)
})

describe('batido del día (issue 477)', () => {
  const manual: MealAddition = { id: 'a1', date: DAY, meal: 'snack', userId: 'u1', foodId: FOODS.whey.id, grams: 25, kind: 'shake', replacesMeal: false }

  it('cuenta lo puesto y lo que la app ofrece, sin macros', () => {
    const out = shakeOut(buildDayView(dayData({ profiles, additions: [manual] }), DAY), 'u1', DAY, NOW)!
    expect(out.puesto).toMatchObject({ gramos: 25, modo: 'ademas' })
    expect(out.se_puede.map((offer) => offer.accion)).toContain('quitar')
    expect(JSON.stringify(out)).not.toMatch(/kcal|proteina|protein/)
  })

  it('quita el añadido y vuelve a subir el plan', async () => {
    const data = dayData({ profiles, additions: [manual] })
    const out = await changeShake(OWNER, { accion: 'quitar', fecha: DAY, quien: 'yo' }, NOW, DAY, deps(data))
    expect(out).toMatchObject({ guardado: true, accion: 'quitar' })
    expect(save).toHaveBeenCalledWith('mcp_shake', expect.objectContaining({ person: 'u1', quien: 'yo', accion: 'quitar', addition_id: 'a1', on_date: DAY }))
    expect(resync).toHaveBeenCalled()
  })

  it('cambia el modo con la dosis de la app y no guarda si la enseñada ya no vale', async () => {
    // Con este objetivo el motor pone su batido de 25 g y deja sustituir la merienda.
    const data = dayData({ profiles: [{ ...SHAKY, proteinGPerKg: 2.2 }, LAURA_PROFILE] })
    const offer = shakeOut(buildDayView(data, DAY), 'u1', DAY, NOW)!.se_puede.find((item) => item.accion === 'cambiar_modo')!
    const input = { accion: 'cambiar_modo' as const, fecha: DAY, quien: 'yo' as const }
    const stale = await changeShake(OWNER, { ...input, gramos: offer.gramos! + 10 }, NOW, DAY, deps(data))
    expect(stale).toMatchObject({ guardado: false })
    expect(save).not.toHaveBeenCalled()
    const done = await changeShake(OWNER, { ...input, gramos: offer.gramos }, NOW, DAY, deps(data))
    expect(done).toMatchObject({ guardado: true })
    expect(save.mock.calls[0][1]).toMatchObject({ addition_id: null, on_meal: 'snack', replaces: true, is_proposed: false, amount: offer.gramos })
  })

  it('lo que no se ofrece no se guarda, ni más de 7 días atrás', async () => {
    const data = dayData({ profiles })
    expect(await changeShake(OWNER, { accion: 'quitar', fecha: DAY, quien: 'yo' }, NOW, DAY, deps(data))).toMatchObject({ guardado: false })
    expect(await changeShake(OWNER, { accion: 'anadir', fecha: '2026-10-01', quien: 'yo' }, NOW, DAY, deps(data))).toMatchObject({ guardado: false })
    expect(save).not.toHaveBeenCalled()
  })
})

const breakfast: MealConfirmation = {
  date: DAY,
  meal: 'breakfast',
  missing: [],
  logs: [{ userId: 'u1', status: 'free', awaySize: null, macros: { kcal: 1600, protein: 90, carbs: 0, fat: 0 } }],
}

describe('aligerar el día (issue 477)', () => {
  const excess = (records: CompensationRecord[] = []) => dayData({ confirmations: [breakfast], records })
  const lightDeps = (data: DayData) => ({ ...deps(data), loadWeek: async () => ({ data: null, error: { message: 'x' } }) }) as never

  it('enseña los gramos antes y después, solo los míos', async () => {
    const out = await readLighten(OWNER, DAY, NOW, lightDeps(excess()))
    expect(out.propuesta!.prevision_si_acepta_kcal).toBeLessThan(out.propuesta!.prevision_kcal)
    expect(JSON.stringify(out)).not.toMatch(/u2|Laura/)
  })

  it('acepta solo con la previsión que se enseñó', async () => {
    const shown = (await readLighten(OWNER, DAY, NOW, lightDeps(excess()))).propuesta!.prevision_si_acepta_kcal
    const stale = await lightenDay(OWNER, { accion: 'aceptar', fecha: DAY, prevision_kcal: shown + 50 }, NOW, lightDeps(excess()))
    expect(stale).toMatchObject({ guardado: false })
    expect(save).not.toHaveBeenCalled()
    const done = await lightenDay(OWNER, { accion: 'aceptar', fecha: DAY, prevision_kcal: shown }, NOW, lightDeps(excess()))
    expect(done).toMatchObject({ guardado: true })
    expect(save.mock.calls[0]).toEqual(['mcp_set_compensation', expect.objectContaining({ person: 'u1', choice: 'accepted', keep: false })])
    expect(resync).toHaveBeenCalled()
  })

  it('rechazar no toca lo aceptado ni vuelve a subir el plan', async () => {
    const done = await lightenDay(OWNER, { accion: 'rechazar', fecha: DAY }, NOW, lightDeps(excess()))
    expect(done).toMatchObject({ guardado: true })
    expect(save.mock.calls[0][1]).toMatchObject({ choice: 'rejected', data: null, keep: true })
    expect(resync).not.toHaveBeenCalled()
  })

  it('sin nada aligerado no hay nada que deshacer', async () => {
    const out = await lightenDay(OWNER, { accion: 'deshacer', fecha: DAY }, NOW, lightDeps(excess()))
    expect(out).toMatchObject({ guardado: false })
    expect(save).not.toHaveBeenCalled()
  })
})

describe('volver a subir el plan', () => {
  it('manda a las RPC del MCP con la persona y dice si falló', async () => {
    const send = vi.fn().mockResolvedValue({ error: null })
    const ok = await resyncWith(send, [
      async (hid, today, own) => {
        await own('sync_meal_needs', { hid, from_date: today })
        return success(null)
      },
    ])(OWNER, NOW)
    expect(ok).toBe(true)
    expect(send).toHaveBeenCalledWith('mcp_sync_meal_needs', { person: 'u1', hid: 'h1', from_date: DAY })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await resyncWith(send, [async () => ({ data: null, error: { message: 'x' } })])(OWNER, NOW)).toBe(false)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtraMeal } from '@/lib/extraMeals'
import { buildDayView } from '@/lib/dayView'
import { DAY, dayData } from '@/test/dayData'
import { extrasOut } from './tools/extraList'
import { manageExtra, saveExtra, type Deps } from './tools/extraMealManage'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const NOW = new Date(`${DAY}T16:00:00`)

const extra = (over: Partial<ExtraMeal> = {}, confirmedAt: string | null = null): ExtraMeal => ({
  id: 'e1',
  date: DAY,
  time: '18:00',
  name: 'Merienda extra',
  away: false,
  createdBy: 'u1',
  people: [
    { userId: 'u1', source: 'foods', items: [{ foodId: 'f-yogur', grams: 100 }], macros: { kcal: 60, protein: 4, carbs: 5, fat: 3 }, estimate: null, missing: [], confirmedAt },
    { userId: 'u2', source: 'estimate', items: [], macros: { kcal: 7771, protein: 1, carbs: 1, fat: 1 }, estimate: { text: 'SECRETO', source: 'manual' }, missing: [], confirmedAt },
  ],
  ...over,
})
const deps = (extras: ExtraMeal[] = [extra()]): Deps => ({
  loadExtras: async () => extras,
  loadFoods: async () => dayData().foods,
  loadMembers: async () => ['u1', 'u2'],
})

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: { id: 'e1', confirmada: false, faltas: [] }, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('comida puntual completa por el MCP (issue 477)', () => {
  const yogur = () => dayData().foods.find((food) => food.id === 'f-yogur')!.name

  it('crea con alimentos de casa y sus macros', async () => {
    const out = await saveExtra(OWNER, { fecha: DAY, hora: '18:00', personas: [{ quien: 'yo', alimentos: [{ alimento: yogur(), gramos: 200 }] }] }, NOW, deps([]))
    expect(out).toMatchObject({ hecho: true, detalle: { estado: 'pendiente', mis_macros: { kcal: 120 } } })
    expect(rpc.mock.calls[0][0]).toBe('mcp_save_extra_meal')
    expect(rpc.mock.calls[0][1].people).toEqual([
      { user_id: 'u1', source: 'foods', items: [{ food_id: 'f-yogur', grams: 200 }], kcal: 120, protein_g: 8, carbs_g: 10, fat_g: 6 },
    ])
  })

  it('al editar conserva lo de la otra persona y no lo enseña', async () => {
    const out = await saveExtra(OWNER, { id: 'e1', fecha: DAY, hora: '19:00', personas: [{ quien: 'yo', alimentos: [{ alimento: yogur(), gramos: 150 }] }] }, NOW, deps())
    const people = rpc.mock.calls[0][1].people as Array<{ user_id: string }>
    expect(people.map((person) => person.user_id).sort()).toEqual(['u1', 'u2'])
    expect(JSON.stringify(out)).not.toContain('SECRETO')
    expect(JSON.stringify(out)).not.toContain('7771')
  })

  it('fuera de casa no admite alimentos, ni se edita lo confirmado, ni se crea más de 7 días atrás', async () => {
    const yo = { quien: 'yo' as const, alimentos: [{ alimento: yogur(), gramos: 1 }] }
    expect(await saveExtra(OWNER, { fecha: DAY, hora: '18:00', fuera: true, personas: [yo] }, NOW, deps([]))).toMatchObject({ hecho: false })
    expect(await saveExtra(OWNER, { id: 'e1', fecha: DAY, hora: '18:00', personas: [yo] }, NOW, deps([extra({}, 'x')]))).toMatchObject({ hecho: false })
    expect(await saveExtra(OWNER, { fecha: '2026-10-01', hora: '18:00', personas: [yo] }, NOW, deps([]))).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('borrar lo de dos exige nombrar a la otra; confirmar y deshacer comprueban el estado', async () => {
    expect(await manageExtra(OWNER, { id: 'e1', accion: 'borrar', personas: ['yo'] }, NOW, deps())).toMatchObject({ hecho: false })
    expect(await manageExtra(OWNER, { id: 'e1', accion: 'deshacer', personas: ['yo'] }, NOW, deps())).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
    rpc.mockResolvedValue({ data: [], error: null })
    expect(await manageExtra(OWNER, { id: 'e1', accion: 'confirmar', personas: ['yo'] }, NOW, deps())).toMatchObject({ hecho: true })
    expect(rpc).toHaveBeenCalledWith('mcp_extra_meal_action', { person: 'u1', hid: 'h1', extra_id: 'e1', accion: 'confirmar', people: ['yo'] })
  })

  it('plan_del_dia lista las puntuales sin macros ni texto de la otra persona', () => {
    const view = buildDayView(dayData({ extraMeals: [extra()] }), DAY)
    const out = extrasOut(view, OWNER)
    expect(out[0]).toMatchObject({ id: 'e1', estado: 'pendiente', para: ['yo', 'otra persona'], mio: { macros: { kcal: 60 } } })
    expect(JSON.stringify(out)).not.toContain('SECRETO')
    expect(JSON.stringify(out)).not.toContain('7771')
  })
})

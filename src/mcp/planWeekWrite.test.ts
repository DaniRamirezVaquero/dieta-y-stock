import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveWeek, type PlanRecords } from '@/lib/planResolve'
import type { PlanWeek } from '@/lib/planWeek'
import type { MealConfirmation } from '@/lib/mealLogs'
import { DAY, dayData } from '@/test/dayData'
import { previewSameForAll, sameForAll } from './tools/sameForAll'
import { batch, rotationWeek, weekChoices } from './tools/weekWrite'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const MONDAY = '2026-11-02'
const SECOND = 'otra-cena'

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: 'nuevo-id', error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

// La dieta de prueba con una segunda cena (sin plato) y, para las tandas, el plato de la primera apto para tanda.
function week(records: Partial<PlanRecords> = {}, extra: Partial<PlanWeek> = {}, monday = MONDAY): PlanWeek {
  const data = dayData()
  const base = data.dietsById.get(data.diets[0].id)!
  const diet = {
    ...base,
    slots: base.slots.map((slot) => {
      if (slot.meal !== 'dinner') return slot
      const other = { ...slot.options[0], id: SECOND, name: 'Tortilla', items: [] }
      return { ...slot, options: [...slot.options, other], allOptions: [...slot.allOptions, other] }
    }),
  }
  const all: PlanRecords = { choices: [], personChoices: [], away: [], batches: [], ...records }
  return {
    monday,
    days: resolveWeek(monday, [diet], all),
    diets: [diet],
    records: all,
    people: [
      { userId: 'u1', name: 'Daniel', person: 1 },
      { userId: 'u2', name: 'Laura', person: 2 },
    ],
    dishes: new Map(data.dishes.map((dish) => [dish.id, { id: dish.id, name: dish.name, batchFriendly: true, fridgeDays: 3 }])),
    ...extra,
  }
}
const load = (records: Partial<PlanRecords> = {}, extra: Partial<PlanWeek> = {}) => async (_: string, monday: string) =>
  week(records, extra, monday)
const dinnerDish = () => {
  const dinner = week().days[1].meals.find((meal) => meal.meal === 'dinner')!
  return week().dishes.get(dinner.option!.items.find((item) => item.dishId)!.dishId!)!
}
const args = () => rpc.mock.calls[0][1] as Record<string, unknown>

describe('tandas', () => {
  it('prepara con todas las comidas que llevan el plato y da raciones', async () => {
    const dish = dinnerDish()
    const out = await batch(OWNER, { accion: 'preparar', plato: dish.name }, DAY, load())
    expect(out).toMatchObject({ hecho: true, detalle: { id: 'nuevo-id', plato: dish.name, dia_cocinar: DAY } })
    expect(args()).toMatchObject({ action: 'preparar', dish: dish.id, cook_on: DAY })
  })

  it('un día de cocinar no válido no se cambia por otro', async () => {
    const out = await batch(OWNER, { accion: 'preparar', plato: dinnerDish().name, dia_cocinar: '2026-11-07' }, DAY, load())
    expect(out).toMatchObject({ hecho: false, motivo: expect.stringContaining('Se puede') })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('dice por qué no se puede', async () => {
    const dish = dinnerDish()
    const dishes = new Map([[dish.id, { ...dish, batchFriendly: false }]])
    expect(await batch(OWNER, { accion: 'preparar', plato: dish.name }, DAY, load({}, { dishes }))).toMatchObject({
      motivo: expect.stringContaining('apto para tanda'),
    })
    expect(await batch(OWNER, { accion: 'preparar', plato: dish.name }, '2026-11-08', load())).toMatchObject({
      motivo: expect.stringContaining('al menos 2'),
    })
  })

  it('deshace por id', async () => {
    await batch(OWNER, { accion: 'deshacer', id: 'b1' }, DAY, load())
    expect(args()).toMatchObject({ action: 'deshacer', batch_id: 'b1' })
  })
})

describe('semana de la rotación', () => {
  const rotating = (weekShifts: PlanWeek['diets'][number]['weekShifts'] = []) => async () => {
    const base = week()
    return { ...base, diets: [{ ...base.diets[0], rotationWeeks: 2 as const, weekShifts }] }
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T12:00:00`))
  })
  afterEach(() => vi.useRealTimers())

  it('guarda el cambio y cómo deshacerlo', async () => {
    const out = await rotationWeek(OWNER, { semana: 1, lunes: '2026-11-16' }, DAY, rotating())
    const shown = (out.detalle as { antes: { semana: number } }).antes.semana
    expect(shown).toBe(2)
    expect(args()).toMatchObject({ from_monday: '2026-11-16', week: 1 })
    expect(out.detalle).toMatchObject({ deshacer: { orden_normal: true } })
  })

  it('no hay orden normal que recuperar sin cambio guardado, ni semanas pasadas', async () => {
    expect(await rotationWeek(OWNER, { orden_normal: true }, DAY, rotating())).toMatchObject({ hecho: false })
    expect(await rotationWeek(OWNER, { semana: 2, lunes: '2026-10-26' }, DAY, rotating())).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('elecciones de toda la semana', () => {
  it('pone una opción en los días que quedan y devuelve lo de antes', async () => {
    const out = await weekChoices(OWNER, { accion: 'toda_la_semana', comida: 'dinner', opcion: 'Tortilla' }, DAY, load())
    expect(out).toMatchObject({ hecho: true, detalle: { opcion: 'Tortilla', queda_en_dias: 6 } })
    expect((args().choices as unknown[]).length).toBe(6)
    expect((out.detalle as { antes: unknown[] }).antes[0]).toMatchObject({ fecha: DAY, comida: 'cena', opcion_id: null })
  })

  it('copia las elecciones de la semana anterior, no las de hace más de cuatro', async () => {
    const source = async (_: string, monday: string) =>
      week(monday === MONDAY ? {} : { choices: [{ date: '2026-10-28', meal: 'dinner', optionId: SECOND }] }, {}, monday)
    const out = await weekChoices(OWNER, { accion: 'copiar' }, DAY, source)
    expect(out).toMatchObject({ hecho: true, detalle: { desde_lunes: '2026-10-26', copiadas: 1 } })
    expect(await weekChoices(OWNER, { accion: 'copiar', desde_lunes: '2026-09-01' }, DAY, source)).toMatchObject({ hecho: false })
  })

  it('restaura sin tocar lo confirmado ni lo pasado', async () => {
    const confirmations: MealConfirmation[] = [
      {
        date: DAY,
        meal: 'dinner',
        missing: [],
        logs: ['u1', 'u2'].map((userId) => ({ userId, status: 'eaten' as const, awaySize: null, macros: null })),
      },
    ]
    const out = await weekChoices(
      OWNER,
      {
        accion: 'restaurar',
        antes: [
          { fecha: '2026-11-02', comida: 'dinner', opcion_id: null },
          { fecha: DAY, comida: 'dinner', opcion_id: null },
          { fecha: '2026-11-04', comida: 'dinner', opcion_id: SECOND },
        ],
      },
      DAY,
      load({}, { confirmations }),
    )
    expect(out).toMatchObject({ hecho: true, detalle: { repuestas: 1, sin_tocar: 2 } })
  })
})

describe('igual para todos', () => {
  const personal: Partial<PlanRecords> = {
    personChoices: [
      { date: DAY, meal: 'dinner', userId: 'u2', optionId: SECOND },
    ],
  }

  it('enseña que la otra persona había elegido, sin decir qué, y exige la clave', async () => {
    const seen = await previewSameForAll(OWNER, { comida: 'dinner' }, DAY, load(personal))
    expect(seen).toMatchObject({ se_puede: true, se_quita: { otra_persona: expect.any(String) } })
    expect(JSON.stringify(seen)).not.toContain('Tortilla')
    expect(await sameForAll(OWNER, { comida: 'dinner', clave: 'vieja' }, DAY, load(personal))).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
    rpc.mockResolvedValue({ data: null, error: null })
    const done = await sameForAll(OWNER, { comida: 'dinner', clave: (seen as { clave: string }).clave }, DAY, load(personal))
    expect(done).toMatchObject({ hecho: true })
    expect(JSON.stringify(done)).not.toContain('Tortilla')
    expect(args().expected).toEqual([{ user_id: 'u2', option_id: SECOND }])
  })

  it('sin elecciones propias no hay nada que hacer', async () => {
    expect(await previewSameForAll(OWNER, { comida: 'dinner' }, DAY, load())).toMatchObject({ se_puede: false })
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DayData } from '@/lib/today'
import { DAY, dayData } from '@/test/dayData'
import { confirmMealWrite, replaceMealWrite, type ConfirmMealInput } from './tools/confirmMealWrite'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const NOW = new Date(`${DAY}T16:00:00`)
const deps = (data: DayData = dayData()) => ({
  loadDay: async () => ({ data, error: null }),
  loadBatch: async () => ({ data: { meals: [], away: [] }, error: null }),
})
const run = (input: ConfirmMealInput, data?: DayData) => confirmMealWrite(OWNER, input, NOW, deps(data))
const fix = (input: ConfirmMealInput, data?: DayData) => replaceMealWrite(OWNER, input, NOW, deps(data))
const autoconfirmada = () =>
  dayData({
    confirmations: [
      {
        date: DAY,
        meal: 'lunch',
        missing: [],
        logs: [
          {
            userId: 'u1',
            status: 'eaten',
            awaySize: null,
            autoConfirmed: true as const,
            macros: { kcal: 787, protein: 67, carbs: 74, fat: 24 },
          },
        ],
      },
    ],
  })

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: { fecha: DAY, comida: 'lunch', estado: 'comida', personas: ['yo'], faltas: [] }, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('confirmar una comida del plan por el MCP (fase 26 A6)', () => {
  it('«comida» manda los macros del plan y las líneas de stock de la propuesta, solo para mí', async () => {
    const out = await run({ comida: 'lunch', estado: 'comida', personas: [{ quien: 'yo' }] })
    expect(out).toMatchObject({
      hecho: true,
      detalle: { comida: 'Almuerzo', fecha: DAY, estado: 'comido según el plan', personas: ['yo'], mis_macros: { kcal: expect.any(Number) } },
    })
    const [name, args] = rpc.mock.calls[0]
    expect(name).toBe('mcp_confirm_meal')
    expect(args).toMatchObject({ person: 'u1', hid: 'h1', on_date: DAY, which_meal: 'lunch', estado: 'comida' })
    expect(args.people).toHaveLength(1)
    expect(args.people[0]).toMatchObject({ quien: 'yo', kcal: expect.any(Number) })
    expect(args.lines.length).toBeGreaterThan(0)
    // Todas las líneas son mías o de la olla: nada a nombre de la otra persona.
    expect(args.lines.every((line: { user_id?: string }) => line.user_id === undefined || line.user_id === 'u1')).toBe(true)
  })

  it('«comida» para los dos incluye a la otra sin enseñar sus macros en la respuesta', async () => {
    const out = await run({ comida: 'dinner', estado: 'comida', personas: [{ quien: 'yo' }, { quien: 'otra' }] })
    expect(out).toMatchObject({ hecho: true, detalle: { personas: ['yo', 'otra persona'] } })
    const args = rpc.mock.calls[0][1]
    expect(args.people.map((person: { quien: string }) => person.quien)).toEqual(['yo', 'otra'])
    const theirs = args.people[1].kcal as number
    expect(JSON.stringify(out)).not.toContain(String(Math.round(theirs)))
  })

  it('«saltada» no lleva macros, líneas ni tanda', async () => {
    const out = await run({ comida: 'snack', estado: 'saltada', personas: [{ quien: 'yo' }] })
    expect(out).toMatchObject({ hecho: true, detalle: { comida: 'Merienda', estado: 'saltada' } })
    expect(rpc.mock.calls[0][1]).toMatchObject({ estado: 'saltada', people: [{ quien: 'yo' }], lines: [], cooked: null })
  })

  it('«fuera» manda texto y macros estimados por persona, sin stock', async () => {
    const out = await run({
      comida: 'lunch',
      estado: 'fuera',
      texto: 'Una pizza',
      personas: [
        { quien: 'yo', kcal: 900, proteina_g: 35, hidratos_g: 110, grasa_g: 32 },
        { quien: 'otra', kcal: 7771, proteina_g: 30, hidratos_g: 90, grasa_g: 25 },
      ],
    })
    expect(out).toMatchObject({
      hecho: true,
      detalle: { estado: 'fuera de casa', personas: ['yo', 'otra persona'], mis_macros: { kcal: 900 } },
    })
    expect(JSON.stringify(out)).not.toContain('7771')
    const args = rpc.mock.calls[0][1]
    expect(args).toMatchObject({ estado: 'fuera', lines: [], cooked: null })
    expect(args.people[0]).toEqual({ quien: 'yo', texto: 'Una pizza', kcal: 900, protein: 35, carbs: 110, fat: 32 })
  })

  it('macros fuera de «fuera», o «fuera» sin texto o sin macros, no toca nada', async () => {
    expect(await run({ comida: 'lunch', estado: 'comida', personas: [{ quien: 'yo', kcal: 900 }] })).toMatchObject({ hecho: false })
    expect(await run({ comida: 'lunch', estado: 'saltada', texto: 'Pizza', personas: [{ quien: 'yo' }] })).toMatchObject({ hecho: false })
    expect(await run({ comida: 'lunch', estado: 'fuera', personas: [{ quien: 'yo', kcal: 900, proteina_g: 1, hidratos_g: 1, grasa_g: 1 }] })).toMatchObject({ hecho: false })
    expect(await run({ comida: 'lunch', estado: 'fuera', texto: 'Pizza', personas: [{ quien: 'yo' }] })).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('fecha futura, pasada de plazo o persona repetida no toca nada', async () => {
    expect(await run({ comida: 'lunch', fecha: '2026-11-04', estado: 'comida', personas: [{ quien: 'yo' }] })).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('aún no ha llegado'),
    })
    expect(await run({ comida: 'lunch', fecha: '2026-10-26', estado: 'comida', personas: [{ quien: 'yo' }] })).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('plazo'),
    })
    expect(await run({ comida: 'lunch', estado: 'comida', personas: [{ quien: 'yo' }, { quien: 'yo' }] })).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('«comida» de quien según el plan come fuera se rechaza sin tocar nada', async () => {
    const data = dayData({
      plan: { choices: [], personChoices: [], away: [{ date: DAY, meal: 'dinner', userId: 'u1' }], batches: [] },
    })
    expect(await run({ comida: 'dinner', estado: 'comida', personas: [{ quien: 'yo' }] }, data)).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('fuera de casa'),
    })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('en un día sin plan «comida» sí vale: es «al final comí lo del plan» y descuenta stock', async () => {
    const away = (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => ({ date: DAY, meal, userId: 'u1' }))
    const data = dayData({ plan: { choices: [], personChoices: [], away, batches: [] } })
    const out = await run({ comida: 'lunch', estado: 'comida', personas: [{ quien: 'yo' }] }, data)
    expect(out).toMatchObject({ hecho: true, detalle: { estado: 'comido según el plan' } })
    expect(rpc.mock.calls[0][1].lines.length).toBeGreaterThan(0)
  })

  it('ya confirmada no se pisa', async () => {
    const data = dayData({
      confirmations: [
        {
          date: DAY,
          meal: 'lunch',
          missing: [],
          logs: [{ userId: 'u1', status: 'eaten', awaySize: null, macros: { kcal: 800, protein: 60, carbs: 80, fat: 20 } }],
        },
      ],
    })
    expect(await run({ comida: 'lunch', estado: 'saltada', personas: [{ quien: 'yo' }] }, data)).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('ya está confirmada'),
    })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('errores conocidos en español y sin filtrar el motivo interno', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'already_confirmed' } })
    expect(await run({ comida: 'lunch', estado: 'comida', personas: [{ quien: 'yo' }] })).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('ya está confirmada'),
    })
    rpc.mockResolvedValue({ data: null, error: { message: 'relation secreta' } })
    const out = await run({ comida: 'lunch', estado: 'comida', personas: [{ quien: 'yo' }] })
    expect(out).toMatchObject({ hecho: false })
    expect(JSON.stringify(out)).not.toContain('secreta')
  })

  it('las faltas de stock salen con nombre', async () => {
    rpc.mockResolvedValue({
      data: { faltas: [{ food_id: 'f-pollo', dish_id: null, quantity: 120 }] },
      error: null,
    })
    const out = await run({ comida: 'lunch', estado: 'comida', personas: [{ quien: 'yo' }] })
    expect(out).toMatchObject({ hecho: true, detalle: { faltaban_en_casa: [{ cantidad: 120 }] } })
  })
})

describe('corregir una comida ya confirmada por el MCP (issue 69)', () => {
  it('autoconfirmada según el plan se corrige a fuera con estimación del agente', async () => {
    const out = await fix(
      {
        comida: 'lunch',
        estado: 'fuera',
        texto: 'Costillar y burrito',
        personas: [{ quien: 'yo', kcal: 1100, proteina_g: 55, hidratos_g: 80, grasa_g: 60 }],
      },
      autoconfirmada(),
    )
    expect(out).toMatchObject({
      hecho: true,
      detalle: { comida: 'Almuerzo', estado: 'fuera de casa', personas: ['yo'], mis_macros: { kcal: 1100 } },
    })
    const [name, args] = rpc.mock.calls[0]
    expect(name).toBe('mcp_replace_meal')
    expect(args).toMatchObject({ estado: 'fuera', lines: [], cooked: null })
    expect(args.people[0]).toEqual({ quien: 'yo', texto: 'Costillar y burrito', kcal: 1100, protein: 55, carbs: 80, fat: 60 })
  })

  it('se corrige a saltada sin macros ni stock', async () => {
    const out = await fix({ comida: 'lunch', estado: 'saltada', personas: [{ quien: 'yo' }] }, autoconfirmada())
    expect(out).toMatchObject({ hecho: true, detalle: { estado: 'saltada' } })
    expect(rpc.mock.calls[0][0]).toBe('mcp_replace_meal')
    expect(rpc.mock.calls[0][1]).toMatchObject({ estado: 'saltada', people: [{ quien: 'yo' }], lines: [], cooked: null })
  })

  it('se corrige a comida con las líneas del plan', async () => {
    const out = await fix({ comida: 'lunch', estado: 'comida', personas: [{ quien: 'yo' }] }, autoconfirmada())
    expect(out).toMatchObject({ hecho: true, detalle: { estado: 'comido según el plan' } })
    expect(rpc.mock.calls[0][1].lines.length).toBeGreaterThan(0)
  })

  it('sin confirmar no crea nada y deriva a confirmar_comida', async () => {
    const out = await fix({ comida: 'lunch', estado: 'saltada', personas: [{ quien: 'yo' }] })
    expect(out).toMatchObject({ hecho: false, motivo: expect.stringContaining('confirmar_comida') })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('corregir a los dos exige registro de los dos', async () => {
    const out = await fix(
      { comida: 'lunch', estado: 'saltada', personas: [{ quien: 'yo' }, { quien: 'otra' }] },
      autoconfirmada(),
    )
    expect(out).toMatchObject({ hecho: false, motivo: expect.stringContaining('no estaba confirmada') })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('not_found de la RPC y confirmation_changed salen en español', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'not_found' } })
    expect(await fix({ comida: 'lunch', estado: 'saltada', personas: [{ quien: 'yo' }] }, autoconfirmada())).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('confirmar_comida'),
    })
    rpc.mockResolvedValue({ data: null, error: { message: 'confirmation_changed' } })
    expect(await fix({ comida: 'lunch', estado: 'saltada', personas: [{ quien: 'yo' }] }, autoconfirmada())).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('desde la app'),
    })
  })
})

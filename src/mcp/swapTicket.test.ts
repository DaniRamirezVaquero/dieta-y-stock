import { beforeEach, describe, expect, it, vi } from 'vitest'
import { standardDiet, FOODS, makeFood } from '@/test/dayFixtures'
import { previewSwap, replaceInDiet, type SwapData } from './tools/dietSwap'
import { importTicket, reviewTicket, type TicketData } from './tools/ticket'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const diet = standardDiet()
const other = { ...FOODS.arroz, id: 'f-quinoa', name: 'Quinoa' }

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: 2, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

// El primer alimento suelto que lleve la dieta de prueba.
const used = diet.slots.flatMap((slot) => slot.allOptions.flatMap((option) => option.items)).find((item) => item.foodId)!
const FROM = [...Object.values(FOODS)].find((food) => food.id === used.foodId)!
const data = (extra: Partial<SwapData> = {}): SwapData => ({
  foods: [...Object.values(FOODS), other],
  dishes: [],
  current: diet,
  others: [],
  ...extra,
})

describe('sustituir en la dieta vigente (#475)', () => {
  it('enseña comidas y macros sin gramos, y no escribe si la dieta ya no es la misma', async () => {
    const preview = previewSwap(data(), FROM.name, 'Quinoa')
    expect(preview).toMatchObject({ hecho: true, detalle: { dieta: { id: diet.id }, por_100g: { ahora: { alimento: 'Quinoa' } } } })
    expect(JSON.stringify((preview.detalle as { comidas: unknown }).comidas)).not.toMatch(/gramos|amount/)
    const out = await replaceInDiet(OWNER, { de: FROM.name, por: 'Quinoa', dieta: 'otra' }, '2026-11-03', { load: async () => data() })
    expect(out).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('con el id enseñado escribe y vuelve a subir el plan', async () => {
    const resync = vi.fn().mockResolvedValue(true)
    const out = await replaceInDiet(OWNER, { de: FROM.name, por: 'Quinoa', dieta: diet.id }, '2026-11-03', { load: async () => data(), resync })
    expect(out).toMatchObject({ hecho: true, detalle: { cambios: 2 } })
    expect(rpc).toHaveBeenCalledWith('mcp_replace_in_diet', expect.objectContaining({ diet: diet.id, from_food: FROM.id, to_food: 'f-quinoa' }))
    expect(resync).toHaveBeenCalled()
  })

  it('sin dieta vigente o sin nada que cambiar no escribe', () => {
    expect(previewSwap(data({ current: null }), FROM.name, 'Quinoa')).toMatchObject({ hecho: false })
    expect(previewSwap(data(), 'Quinoa', FROM.name)).toMatchObject({ hecho: false, motivo: expect.stringContaining('no lleva') })
  })
})

describe('importar un ticket por el MCP (#475)', () => {
  const rice = { ...FOODS.arroz, stockMode: 'weighed' as const }
  const paper = makeFood('f-papel', 'Papel de cocina', 0, 0, 0, 0, { household: true, stockMode: 'presence' })
  const ticket = (lineas: Parameters<typeof importTicket>[1]['lineas']) => ({ codigo: '0000-000-000001', fecha: '2026-11-03', lineas })
  const load = (extra: Partial<TicketData> = {}) => async (): Promise<TicketData> => ({
    foods: [rice, paper], aliases: [], suggestions: new Map(), marked: [], imported: false, ...extra,
  })

  it('una línea sin resolver o ambigua no escribe nada', async () => {
    const out = await importTicket(OWNER, ticket([{ descripcion: 'ARROZ', alimento: rice.name, gramos_por_unidad: 500 }, { descripcion: 'COSA' }]), load())
    expect(out).toMatchObject({ hecho: false, detalle: { lineas: [{ descripcion: 'COSA' }] } })
    const noGrams = await importTicket(OWNER, ticket([{ descripcion: 'ARROZ', alimento: rice.name }]), load())
    expect(noGrams).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('suma líneas repetidas, sustituye lo marcado y avisa de lo saltado', async () => {
    const marked = [{ itemId: 'i1', foodId: rice.id, grams: 500 }]
    const out = await importTicket(
      OWNER,
      ticket([
        { descripcion: 'ARROZ', alimento: rice.name, gramos_por_unidad: 500 },
        { descripcion: 'arroz' },
        { descripcion: 'PAPEL', alimento: paper.name },
        { descripcion: 'BOLSA', saltar: true },
      ]),
      load({ marked }),
    )
    expect(out).toMatchObject({ hecho: true, detalle: { al_stock: 2, saltadas: 1, aviso: expect.stringContaining('saltadas') } })
    expect(rpc).toHaveBeenCalledWith('mcp_import_receipt', expect.objectContaining({
      receipt: expect.objectContaining({
        code: '0000-000-000001',
        lines: expect.arrayContaining([expect.objectContaining({ alias: 'arroz', quantity: 1000, replaces: ['i1'] })]),
      }),
    }))
  })

  it('dos compras no sustituyen; un ticket ya importado no cambia nada', async () => {
    const marked = [{ itemId: 'i1', foodId: rice.id, grams: 500 }]
    await importTicket(OWNER, ticket([{ descripcion: 'ARROZ', alimento: rice.name, gramos_por_unidad: 500, dos_compras: true }]), load({ marked }))
    expect(rpc.mock.calls[0][1].receipt.lines[0].replaces).toBeUndefined()
    rpc.mockClear()
    expect(await importTicket(OWNER, ticket([{ descripcion: 'ARROZ', ignorar: true }]), load({ imported: true }))).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('revisar dice el estado de cada línea sin escribir', async () => {
    const out = await reviewTicket(OWNER, ticket([{ descripcion: 'ARROZ' }, { descripcion: 'XYZ' }]), load())
    expect(out).toMatchObject({ hecho: true, detalle: { ya_importado: false, lineas: [{ estado: 'propuesta' }, { estado: 'sin_emparejar' }] } })
    expect(rpc).not.toHaveBeenCalled()
  })
})

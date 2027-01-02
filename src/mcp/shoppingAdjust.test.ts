import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShoppingList, ShoppingRow } from '@/lib/shoppingList'
import { makeFood } from '@/test/dayFixtures'
import { assertReadOnly } from './readOnlyFetch'
import { householdItem } from './tools/householdWrite'
import { adjustShopping, setMargin } from './tools/shoppingAdjust'
import { shoppingOut } from './tools/shopping'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const row = (name: string, extra: Partial<ShoppingRow> = {}): ShoppingRow => ({
  foodId: `f-${name}`, name, store: 'mercadona', listWeek: '2026-11-02', purchaseWeeks: ['2026-11-02'], toBuy: null,
  bought: 0, inStock: 0, checked: false, notes: [], uses: [], presence: null, household: false, ...extra,
})
const list = (rows: ShoppingRow[], skipped: ShoppingRow[] = []): ShoppingList => ({
  stores: [{ store: 'mercadona', rows, checked: 0 }], freshWeeks: [], covered: [], skipped, coveredMeals: [], hasMargin: false, peopleWithoutTarget: [],
})
const load = (data: ShoppingList) => async () => ({ list: data, lastMonday: '2026-11-09' })

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: 1, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('ajustar la compra por el MCP (#475)', () => {
  it('quita lo añadido a mano hasta la última semana de la lista', async () => {
    const data = list([row('Arroz', { notes: ['extra'] }), row('Pollo')])
    expect(await adjustShopping(OWNER, { accion: 'quitar_extra', alimento: 'arroz' }, '2026-11-03', { load: load(data) })).toMatchObject({ hecho: true })
    expect(rpc).toHaveBeenCalledWith('mcp_adjust_shopping', expect.objectContaining({ action: 'quitar_extra', food: 'f-Arroz', week: '2026-11-09' }))
    rpc.mockClear()
    expect(await adjustShopping(OWNER, { accion: 'quitar_extra', alimento: 'pollo' }, '2026-11-03', { load: load(data) })).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('esta vez no y volver a pedir, con su semana', async () => {
    const two = list([row('Pollo'), row('Pollo', { listWeek: '2026-11-09' })])
    const ask = await adjustShopping(OWNER, { accion: 'esta_vez_no', alimento: 'pollo' }, '2026-11-03', { load: load(two) })
    expect(ask).toMatchObject({ hecho: false, motivo: expect.stringContaining('2026-11-09') })
    await adjustShopping(OWNER, { accion: 'esta_vez_no', alimento: 'pollo', semana: '2026-11-09' }, '2026-11-03', { load: load(two) })
    expect(rpc).toHaveBeenCalledWith('mcp_adjust_shopping', expect.objectContaining({ week: '2026-11-09' }))
    const skipped = list([], [row('Pollo')])
    expect(await adjustShopping(OWNER, { accion: 'volver_a_pedir', alimento: 'pollo' }, '2026-11-03', { load: load(skipped) })).toMatchObject({ hecho: true })
  })

  it('acepta el equivalente con lo que hay en casa y vuelve a subir el plan', async () => {
    const swap = { foodId: 'f-congelado', name: 'Pollo congelado', grams: 300, available: 450, frozen: true, accepted: false }
    const data = list([row('Pollo', { swap })])
    const resync = vi.fn().mockResolvedValue(true)
    const out = await adjustShopping(OWNER, { accion: 'usar_equivalente', alimento: 'pollo' }, '2026-11-03', { load: load(data), resync })
    expect(out).toMatchObject({ hecho: true, detalle: { equivalente: 'Pollo congelado', ahora: 'se usa lo de casa' } })
    expect(rpc).toHaveBeenCalledWith('mcp_adjust_shopping', expect.objectContaining({ use_food: 'f-congelado', grams: 450 }))
    expect(resync).toHaveBeenCalled()
    expect(shoppingOut(data, { onlyPending: false }).tiendas[0].filas[0]).toMatchObject({ equivalente_en_casa: { estado: 'propuesto' } })
    expect(shoppingOut(list([], [row('Pan')]), { onlyPending: false })).toMatchObject({ esta_vez_no: [{ alimento: 'Pan' }] })
  })

  it('el margen dice el de antes', async () => {
    rpc.mockResolvedValue({ data: 5, error: null })
    expect(await setMargin(OWNER, 10)).toMatchObject({ hecho: true, detalle: { margen_antes_pct: 5, margen_ahora_pct: 10 } })
  })

  it('la lectura incluye los equivalentes (si no, la lista no coincide con la de la app)', () => {
    expect(() => assertReadOnly('GET', 'http://x/rest/v1/food_swaps?select=food_id')).not.toThrow()
    expect(() => assertReadOnly('POST', 'http://x/rest/v1/food_swaps')).toThrow()
  })
})

describe('productos de casa por el MCP (#475)', () => {
  const papel = makeFood('f-papel', 'Papel higiénico', 0, 0, 0, 0, { household: true, stockMode: 'presence', householdUnit: 'pack' })
  const pollo = makeFood('f-pollo', 'Pollo', 100, 20, 0, 2)
  const data = async () => ({ foods: [papel, pollo], presence: new Map([['f-papel', { foodId: 'f-papel', inStock: true, listWeek: null, wantQty: 2 }]]) })

  it('pide con la cantidad recordada y dice antes y después', async () => {
    const out = await householdItem(OWNER, { accion: 'pedir', nombre: 'papel' }, data)
    expect(out).toMatchObject({ hecho: true, detalle: { antes: { hay: true, cantidad_pedida: '2 packs' }, ahora: { en_la_lista: true, cantidad_pedida: '2 packs' } } })
    expect(rpc).toHaveBeenCalledWith('mcp_household_item', expect.objectContaining({ action: 'pedir', food: 'f-papel', qty: null }))
  })

  it('crear con un nombre de comida no escribe; la comida no se borra por aquí', async () => {
    expect(await householdItem(OWNER, { accion: 'crear', nombre: 'pollo' }, data)).toMatchObject({ hecho: false })
    expect(await householdItem(OWNER, { accion: 'borrar', nombre: 'Pollo' }, data)).toMatchObject({ hecho: false, motivo: expect.stringContaining('borrar_alimento') })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('crear uno que existe lo reutiliza y lo dice', async () => {
    const out = await householdItem(OWNER, { accion: 'crear', nombre: 'papel higiénico', cantidad: 3 }, data)
    expect(out).toMatchObject({ hecho: true, detalle: { aviso: expect.stringContaining('Ya existía') } })
    expect(rpc).toHaveBeenCalledWith('mcp_household_item', expect.objectContaining({ action: 'crear', store: 'other', qty: 3 }))
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Food } from '@/lib/foods'
import type { ShoppingList, ShoppingRow } from '@/lib/shoppingList'
import { addExtra, buyRow, unbuyRow } from './tools/shoppingWrite'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeClient: () => ({ rpc: (...args: unknown[]) => rpc(...args) }) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const row = (extra: Partial<ShoppingRow>): ShoppingRow => ({
  foodId: 'f-pollo', name: 'Pechuga de pollo', store: 'butcher', listWeek: '2026-12-14', purchaseWeeks: ['2026-12-14'],
  toBuy: { grams: 1000, units: null, unitName: null }, bought: 0, inStock: 0, checked: false, marginOnly: false,
  notes: [], uses: [], presence: null, household: false, ...extra,
})
const food = (id: string, name: string, extra: Partial<Food> = {}) => ({ id, name, location: 'fridge', household: false, ...extra }) as Food
const rows = [
  row({}),
  row({ foodId: 'f-huevos', name: 'Huevos', checked: true, bought: 600 }),
  row({ foodId: 'f-sal', name: 'Pechuga de pavo', toBuy: null }),
]
const list = { stores: [{ store: 'butcher', rows, checked: 1 }], freshWeeks: [], covered: [], skipped: [] } as unknown as ShoppingList
const foods = new Map([
  food('f-pollo', 'Pechuga de pollo'), food('f-huevos', 'Huevos'), food('f-pavo', 'Pechuga de pavo'),
  food('f-papel', 'Papel de cocina', { household: true }),
].map((item) => [item.id, item]))

vi.mock('./tools/shopping', () => ({ loadCurrentShopping: async () => ({ list, foods, monday: '2026-12-14' }) }))

const OWNER = { userId: 'u1', householdId: 'h1' }
beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: null, error: null })
})

describe('escritura de la compra por el MCP', () => {
  it('marca comprada la fila con su cantidad redondeada, su semana y su sitio habitual', async () => {
    expect(await buyRow(OWNER, 'pollo', '2026-12-14')).toMatchObject({ hecho: true, detalle: { alimento: 'Pechuga de pollo', gramos: 1000 } })
    expect(rpc).toHaveBeenCalledWith('mcp_buy', { person: 'u1', hid: 'h1', food: 'f-pollo', grams: 1000, loc: 'fridge', week: '2026-12-14' })
  })

  it('un nombre ambiguo o inexistente no toca nada', async () => {
    expect(await buyRow(OWNER, 'pechuga', '2026-12-14')).toMatchObject({ hecho: false, motivo: expect.stringContaining('ambiguo') })
    expect(await buyRow(OWNER, 'tofu', '2026-12-14')).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('una fila «a gusto» no se marca por aquí', async () => {
    expect(await buyRow(OWNER, 'pavo', '2026-12-14')).toMatchObject({ hecho: false, motivo: expect.stringContaining('a gusto') })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('desmarca solo lo comprado y dice si ya se abrió', async () => {
    expect(await unbuyRow(OWNER, 'huevos', '2026-12-14')).toMatchObject({ hecho: true })
    expect(rpc).toHaveBeenCalledWith('mcp_unbuy', { person: 'u1', hid: 'h1', food: 'f-huevos', weeks: ['2026-12-14'] })
    rpc.mockResolvedValue({ data: null, error: { message: 'stock_changed' } })
    expect(await unbuyRow(OWNER, 'huevos', '2026-12-14')).toMatchObject({ hecho: false, motivo: expect.stringContaining('no he tocado nada') })
    expect(await unbuyRow(OWNER, 'pollo', '2026-12-14')).toMatchObject({ hecho: false })
  })

  it('añade un extra del catálogo a la semana de hoy, y no un producto de la casa', async () => {
    expect(await addExtra(OWNER, 'huevos', 300, '2026-12-14')).toMatchObject({ hecho: true, detalle: { gramos: 300 } })
    expect(rpc).toHaveBeenCalledWith('mcp_add_shopping_extra', { person: 'u1', hid: 'h1', food: 'f-huevos', week: '2026-12-14', grams: 300 })
    rpc.mockClear()
    expect(await addExtra(OWNER, 'papel', null, '2026-12-14')).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('un fallo de la base no enseña el motivo interno', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'relation secreta' } })
    const out = await buyRow(OWNER, 'pollo', '2026-12-14')
    expect(JSON.stringify(out)).not.toContain('secreta')
  })
})

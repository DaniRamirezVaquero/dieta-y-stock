import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }))

import { createHouseholdItem, markHouseholdMissing, setHouseholdQuantity } from './householdItems'

beforeEach(() => rpc.mockReset())

describe('createHouseholdItem', () => {
  it('crea el producto de casa con su unidad, tienda y cantidad', async () => {
    rpc.mockResolvedValue({ data: 'f1', error: null })
    const result = await createHouseholdItem('h1', { name: ' Agua ', unit: 'pack', store: 'mercadona', quantity: 2 })
    expect(result).toEqual({ data: 'f1', error: null })
    expect(rpc).toHaveBeenCalledWith('create_household_item', {
      hid: 'h1',
      item_name: 'Agua',
      store: 'mercadona',
      unit: 'pack',
      qty: 2,
    })
  })

  it('vincula el producto de Mercadona y admite no poner nombre si lo hay', async () => {
    rpc.mockResolvedValue({ data: 'f1', error: null })
    await createHouseholdItem('h1', { name: '', unit: null, store: 'mercadona', productId: '4241' })
    expect(rpc).toHaveBeenCalledWith('create_household_item', { hid: 'h1', item_name: '', store: 'mercadona', product: '4241' })
  })

  it.each([
    [{ name: '  ', unit: null, store: 'other' as const }, 'name'],
    [{ name: 'x'.repeat(81), unit: null, store: 'other' as const }, 'name'],
    [{ name: 'Agua', unit: 'cubo', store: 'other' as const }, 'unit'],
    [{ name: 'Agua', unit: 'pack', store: 'other' as const, quantity: 0 }, 'quantity'],
    [{ name: 'Agua', unit: 'pack', store: 'other' as const, quantity: 20000 }, 'quantity'],
  ])('rechaza datos que no valen sin llamar a la base', async (item, field) => {
    const result = await createHouseholdItem('h1', item)
    expect(result.error?.field).toBe(field)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('traduce el error de un nombre ya usado por comida', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'name_taken' } })
    const result = await createHouseholdItem('h1', { name: 'Pollo', unit: null, store: 'other' })
    expect(result.error?.message).toContain('Ya tienes un alimento con ese nombre')
  })
})

describe('setHouseholdQuantity', () => {
  it('guarda y borra la cantidad', async () => {
    rpc.mockResolvedValue({ error: null })
    expect((await setHouseholdQuantity('h1', 'f1', 3)).error).toBeNull()
    expect(rpc).toHaveBeenLastCalledWith('set_household_quantity', { hid: 'h1', food: 'f1', qty: 3 })
    await setHouseholdQuantity('h1', 'f1', null)
    expect(rpc).toHaveBeenLastCalledWith('set_household_quantity', { hid: 'h1', food: 'f1' })
  })

  it('no acepta una cantidad inválida', async () => {
    expect((await setHouseholdQuantity('h1', 'f1', -1)).error?.field).toBe('quantity')
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('markHouseholdMissing', () => {
  it('«No hay» lo devuelve a la lista sin tocar la cantidad recordada', async () => {
    rpc.mockResolvedValue({ error: null })
    await markHouseholdMissing('h1', 'f1')
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('set_food_presence', { hid: 'h1', food: 'f1', present: false })
  })

  it('con cantidad la apunta antes de marcar «no hay»', async () => {
    rpc.mockResolvedValue({ error: null })
    await markHouseholdMissing('h1', 'f1', 2)
    expect(rpc.mock.calls.map((call) => call[0])).toEqual(['set_household_quantity', 'set_food_presence'])
  })

  it('si falla la cantidad no marca nada', async () => {
    rpc.mockResolvedValue({ error: { message: 'boom' } })
    expect((await markHouseholdMissing('h1', 'f1', 2)).error).not.toBeNull()
    expect(rpc).toHaveBeenCalledTimes(1)
  })
})

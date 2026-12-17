import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))

import { fetchReceiptAliases, importReceipt } from './receipts'

function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}

beforeEach(() => {
  from.mockReset()
  rpc.mockReset()
})

describe('fetchReceiptAliases', () => {
  it('mapea las filas y convierte los gramos a número', async () => {
    from.mockReturnValue(
      queryChain({
        data: [
          { alias: 'pechuga 2 und', food_id: 'f1', unit_grams: '450.0', ignored: false },
          { alias: 'higienico doble roll', food_id: null, unit_grams: null, ignored: true },
        ],
        error: null,
      }),
    )
    const result = await fetchReceiptAliases('h1')
    expect(from).toHaveBeenCalledWith('receipt_aliases')
    expect(result.data).toEqual([
      { alias: 'pechuga 2 und', foodId: 'f1', unitGrams: 450, ignored: false },
      { alias: 'higienico doble roll', foodId: null, unitGrams: null, ignored: true },
    ])
  })

  it('devuelve el error de carga si falla', async () => {
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    expect((await fetchReceiptAliases('h1')).error?.message).toMatch(/cargar/)
  })
})

describe('importReceipt', () => {
  const payload = { code: 'C1', purchased_on: '2026-10-24', list_week: '2026-10-26', lines: [{ alias: 'x', action: 'skip' as const }] }

  it('manda el payload tal cual a la RPC y devuelve el id', async () => {
    rpc.mockResolvedValue({ data: 'r1', error: null })
    const result = await importReceipt('h1', payload)
    expect(rpc).toHaveBeenCalledWith('import_receipt', { hid: 'h1', receipt: payload })
    expect(result.data).toBe('r1')
  })

  it('traduce el error de ticket repetido', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'receipt_already_imported' } })
    expect((await importReceipt('h1', payload)).error?.message).toBe('Este ticket ya está en el stock.')
  })

  it('traduce el de líneas que no encajan y cae al genérico si no se conoce', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'invalid_receipt' } })
    expect((await importReceipt('h1', payload)).error?.message).toMatch(/no encajan/)
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    expect((await importReceipt('h1', payload)).error?.message).toMatch(/No se ha podido guardar/)
  })
})

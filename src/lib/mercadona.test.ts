import { FunctionsHttpError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc, invoke } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), invoke: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc, functions: { invoke } } }))

import { fetchMercadonaAisles, fetchProductEan, searchMercadonaProducts, suggestMercadonaProducts } from './mercadona'

const row = (id: string, name: string) => ({
  id, display_name: name, packaging: 'Bandeja', thumbnail_url: null, size_format: 'kg', unit_size: '0.520',
  total_units: null, unit_name: null, pack_size: null, drained_weight: null, approx_size: true, is_pack: false, ean: null,
})

function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'in']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}

beforeEach(() => {
  from.mockReset()
  rpc.mockReset()
  invoke.mockReset()
})

describe('searchMercadonaProducts', () => {
  it('con menos de 2 caracteres no llama', async () => {
    const result = await searchMercadonaProducts(' p ')
    expect(result.data).toEqual([])
    expect(rpc).not.toHaveBeenCalled()
  })
  it('normaliza la consulta y mapea las filas', async () => {
    rpc.mockResolvedValue({ data: [row('2787', 'Filetes pechuga de pollo')], error: null })
    const result = await searchMercadonaProducts('  PLÁTANO ')
    expect(rpc).toHaveBeenCalledWith('search_mercadona_products', { q: 'platano', lim: 20, scope: 'food' })
    expect(result.data?.[0]).toMatchObject({ id: '2787', name: 'Filetes pechuga de pollo', unitSize: 0.52 })
  })
  it('con ámbito all busca también casa (lista de la compra)', async () => {
    rpc.mockResolvedValue({ data: [row('5191', 'Papel higiénico doble rollo')], error: null })
    const result = await searchMercadonaProducts('papel higiénico', 'all')
    expect(rpc).toHaveBeenCalledWith('search_mercadona_products', { q: 'papel higienico', lim: 20, scope: 'all' })
    expect(result.data?.[0]).toMatchObject({ id: '5191', name: 'Papel higiénico doble rollo' })
  })
  it('un fallo da un mensaje en español', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    const result = await searchMercadonaProducts('pollo')
    expect(result.error?.message).toContain('Mercadona')
  })
})

describe('suggestMercadonaProducts', () => {
  it('sin descripciones no llama', async () => {
    const result = await suggestMercadonaProducts([])
    expect(result.data?.size).toBe(0)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('una RPC y una consulta; ordena por rank y agrupa por alias', async () => {
    rpc.mockResolvedValue({
      data: [
        { query: 'pechuga 2 und', product_id: '2', rank: 2 },
        { query: 'pechuga 2 und', product_id: '1', rank: 1 },
      ],
      error: null,
    })
    from.mockReturnValue(queryChain({ data: [row('1', 'Filetes'), row('2', 'Enteras')], error: null }))
    const result = await suggestMercadonaProducts(['PECHUGA 2 UND', 'pechuga  2 und'])
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('suggest_mercadona_products', { queries: ['pechuga 2 und'], scope: 'food' })
    expect(from).toHaveBeenCalledTimes(1)
    expect(result.data?.get('pechuga 2 und')?.map((p) => p.id)).toEqual(['1', '2'])
  })
  it('con ámbito all propone también casa (ticket)', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    await suggestMercadonaProducts(['higienico doble roll'], 'all')
    expect(rpc).toHaveBeenCalledWith('suggest_mercadona_products', { queries: ['higienico doble roll'], scope: 'all' })
  })
  it('sin propuestas no pide las fichas', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    const result = await suggestMercadonaProducts(['cosa rara'])
    expect(result.data?.size).toBe(0)
    expect(from).not.toHaveBeenCalled()
  })
  it('si falla la RPC o la consulta devuelve error', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await suggestMercadonaProducts(['pollo'])).error).not.toBeNull()
    rpc.mockResolvedValue({ data: [{ query: 'pollo', product_id: '1', rank: 1 }], error: null })
    from.mockReturnValue(queryChain({ data: null, error: { message: 'x' } }))
    expect((await suggestMercadonaProducts(['pollo'])).error).not.toBeNull()
  })
})

describe('fetchProductEan', () => {
  it('devuelve el EAN', async () => {
    invoke.mockResolvedValue({ data: { ean: '8480000123456' }, error: null })
    const result = await fetchProductEan('2787')
    expect(invoke).toHaveBeenCalledWith('mercadona-product', { body: { productId: '2787' } })
    expect(result.data).toBe('8480000123456')
  })
  it('404 → producto no encontrado', async () => {
    invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(new Response('{}', { status: 404 })) })
    const result = await fetchProductEan('2787')
    expect(result.error?.message).toContain('ya no está')
  })
  it('404 con ean_not_found → no da el código de barras (no «ya no está»)', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: new FunctionsHttpError(new Response(JSON.stringify({ error: 'ean_not_found' }), { status: 404 })),
    })
    const result = await fetchProductEan('2787')
    expect(result.error?.message).toBe('Mercadona no da el código de barras de este producto.')
  })
  it('404 con product_not_found o con cuerpo ilegible → ya no está', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: new FunctionsHttpError(new Response(JSON.stringify({ error: 'product_not_found' }), { status: 404 })),
    })
    expect((await fetchProductEan('2787')).error?.message).toContain('ya no está')
    invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(new Response('no json', { status: 404 })) })
    expect((await fetchProductEan('2787')).error?.message).toContain('ya no está')
  })
  it('otro fallo → Mercadona no disponible; sin EAN también', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('red') })
    expect((await fetchProductEan('1')).error?.message).toContain('Mercadona')
    invoke.mockResolvedValue({ data: {}, error: null })
    expect((await fetchProductEan('1')).error?.message).toContain('Mercadona')
  })
})

describe('fetchMercadonaAisles', () => {
  it('devuelve un mapa id → pasillo', async () => {
    const rows = [
      { id: 38, name: 'Aves y pollo', root_id: 12, root_name: 'Carne', position: 2 },
      { id: 40, name: 'Atún', root_id: 9, root_name: null, position: null },
    ]
    from.mockReturnValue(queryChain({ data: rows, error: null }))
    const result = await fetchMercadonaAisles()
    expect(from).toHaveBeenCalledWith('mercadona_categories')
    expect(result.data?.get(38)).toEqual({ name: 'Aves y pollo', rootId: 12, rootName: 'Carne', position: 2 })
    expect(result.data?.get(40)).toEqual({ name: 'Atún', rootId: 9, rootName: null, position: null })
  })
  it('un fallo da un mensaje en español', async () => {
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    const result = await fetchMercadonaAisles()
    expect(result.data).toBeNull()
    expect(result.error?.message).toMatch(/Mercadona/)
  })
})

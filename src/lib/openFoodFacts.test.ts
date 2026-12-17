import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchOffMacros, parseOffMacros, searchOffFoods } from './openFoodFacts'

const full = {
  status: 1,
  product: { nutriments: { 'energy-kcal_100g': 63, proteins_100g: 4.3, carbohydrates_100g: 5.2, fat_100g: 3 } },
}
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

afterEach(() => vi.unstubAllGlobals())

describe('parseOffMacros', () => {
  it('lee los cuatro valores', () => {
    expect(parseOffMacros(full)).toEqual({ kcal: 63, protein: 4.3, carbs: 5.2, fat: 3 })
  })
  it('acepta números como texto', () => {
    const json = { product: { nutriments: { 'energy-kcal_100g': '63', proteins_100g: '4.3', carbohydrates_100g: '5', fat_100g: '3' } } }
    expect(parseOffMacros(json)?.protein).toBe(4.3)
  })
  it('si falta fat_100g devuelve null', () => {
    const { fat_100g: _fat, ...rest } = full.product.nutriments
    expect(parseOffMacros({ product: { nutriments: rest } })).toBeNull()
  })
  it('si la suma de macros pasa de 100 devuelve null', () => {
    const json = { product: { nutriments: { ...full.product.nutriments, proteins_100g: 60, carbohydrates_100g: 30, fat_100g: 20 } } }
    expect(parseOffMacros(json)).toBeNull()
  })
  it.each([
    ['texto', 'mucho'],
    ['negativo', -1],
    ['vacío', ''],
    ['nulo', null],
  ])('un valor %s devuelve null', (_name, value) => {
    const json = { product: { nutriments: { ...full.product.nutriments, proteins_100g: value } } }
    expect(parseOffMacros(json)).toBeNull()
  })
  it('kcal por encima de 900 devuelve null', () => {
    expect(parseOffMacros({ product: { nutriments: { ...full.product.nutriments, 'energy-kcal_100g': 1200 } } })).toBeNull()
  })
  it.each([null, undefined, 'x', {}, { product: {} }])('forma ajena %j devuelve null', (input) => {
    expect(parseOffMacros(input)).toBeNull()
  })
})

describe('fetchOffMacros', () => {
  it('200 completo', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(full))
    vi.stubGlobal('fetch', fetchMock)
    const result = await fetchOffMacros('8480000123456')
    expect(result.data).toEqual({ kcal: 63, protein: 4.3, carbs: 5.2, fat: 3 })
    expect(fetchMock.mock.calls[0][0]).toBe('https://world.openfoodfacts.org/api/v2/product/8480000123456.json?fields=nutriments')
  })
  it('200 incompleto', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status: 1, product: { nutriments: {} } })))
    expect((await fetchOffMacros('8480000123456')).error?.message).toBe('Open Food Facts no tiene sus macros completos.')
  })
  it('404 o status 0: no está en OFF', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status: 0 }, 404)))
    expect((await fetchOffMacros('8402001027482')).error?.message).toBe('Este producto no está en Open Food Facts.')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status: 0 })))
    expect((await fetchOffMacros('8402001027482')).error?.message).toBe('Este producto no está en Open Food Facts.')
  })
  it('red caída, 500 o JSON roto', async () => {
    const down = 'No hemos podido consultar Open Food Facts. Vuelve a intentarlo.'
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('red')))
    expect((await fetchOffMacros('8480000123456')).error?.message).toBe(down)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({}, 500)))
    expect((await fetchOffMacros('8480000123456')).error?.message).toBe(down)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('no json', { status: 200 })))
    expect((await fetchOffMacros('8480000123456')).error?.message).toBe(down)
  })
  it('un EAN inválido no llama', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect((await fetchOffMacros('12ab')).error).not.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('searchOffFoods', () => {
  const nutriments = { 'energy-kcal_100g': 52, proteins_100g: 0.3, carbohydrates_100g: 13.8, fat_100g: 0.2 }
  const found = (products: unknown[]) => response({ count: products.length, products })

  it('devuelve los productos con los cuatro macros y pide solo el nombre', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      found([
        { product_name: 'Manzana golden', nutriments },
        { product_name: 'Sin macros', nutriments: {} },
        { nutriments },
      ]),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = await searchOffFoods('manzana golden')
    expect(result.data).toEqual([{ name: 'Manzana golden', macros: { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2 } }])
    const url = new URL(fetchMock.mock.calls[0][0] as string)
    expect(url.searchParams.get('search_terms')).toBe('manzana golden')
    expect(url.searchParams.get('fields')).toBe('product_name,nutriments')
    expect(url.searchParams.get('cc')).toBe('es')
  })
  it('un nombre demasiado corto no llama', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect((await searchOffFoods(' a ')).data).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('sin resultados devuelve una lista vacía', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(found([])))
    expect((await searchOffFoods('xyzzy')).data).toEqual([])
  })
  it('red caída, 503 o HTML de «página no disponible» es un error recuperable', async () => {
    const down = 'No hemos podido consultar Open Food Facts. Vuelve a intentarlo.'
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('red')))
    expect((await searchOffFoods('manzana')).error?.message).toBe(down)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({}, 503)))
    expect((await searchOffFoods('manzana')).error?.message).toBe(down)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<!DOCTYPE html>', { status: 200 })))
    expect((await searchOffFoods('manzana')).error?.message).toBe(down)
  })
})

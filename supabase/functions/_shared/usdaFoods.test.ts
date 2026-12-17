import { describe, expect, it } from 'vitest'
import { normalizeQuery, parseUsdaSearch, searchUrl, translateFood } from './usdaFoods'

const nutrient = (nutrientId: number, value: number) => ({ nutrientId, value })
const food = (description: string, nutrients: ReturnType<typeof nutrient>[], dataType = 'SR Legacy') => ({
  fdcId: 1,
  description,
  dataType,
  foodNutrients: nutrients,
})

describe('normalizeQuery', () => {
  it('quita acentos, mayúsculas, signos y espacios de sobra', () => {
    expect(normalizeQuery('  Pechuga  de POLLO, ')).toBe('pechuga de pollo')
  })
})

describe('translateFood', () => {
  it('traduce un alimento común, con o sin plural y acentos', () => {
    expect(translateFood('Manzana')?.query).toBe('apples raw')
    expect(translateFood('manzanas')?.query).toBe('apples raw')
    expect(translateFood('Plátano')?.query).toBe('bananas raw')
  })
  it('entiende los plurales en -es y -ces (tomates, aguacates, nueces, calabacines)', () => {
    expect(translateFood('Tomates')?.query).toBe('tomatoes red ripe raw')
    expect(translateFood('aguacates')?.query).toBe('avocados raw')
    expect(translateFood('Nueces')?.query).toBe('nuts walnuts english')
    expect(translateFood('calabacines')?.query).toBe('squash summer zucchini raw')
  })
  it('traduce nombres de varias palabras', () => {
    expect(translateFood('pechuga de pollo')?.head).toBe('chicken, broilers or fryers, breast')
  })
  it('devuelve null si no lo conoce (no se busca español en una base inglesa)', () => {
    expect(translateFood('xyzzy raro')).toBeNull()
    expect(translateFood('')).toBeNull()
  })
})

describe('searchUrl', () => {
  it('pide solo Foundation y SR Legacy y limita el tamaño', () => {
    const url = new URL(searchUrl('apples raw', 'KEY'))
    expect(url.hostname).toBe('api.nal.usda.gov')
    expect(url.searchParams.get('query')).toBe('apples raw')
    expect(url.searchParams.get('dataType')).toBe('Foundation,SR Legacy')
    expect(url.searchParams.get('api_key')).toBe('KEY')
    expect(Number(url.searchParams.get('pageSize'))).toBeLessThanOrEqual(25)
  })
})

describe('parseUsdaSearch', () => {
  const head = 'apples'
  it('lee los cuatro macros de SR Legacy (kcal = 1008)', () => {
    const json = { foods: [food('Apples, raw, with skin', [nutrient(1008, 52), nutrient(1003, 0.3), nutrient(1005, 13.8), nutrient(1004, 0.2)])] }
    expect(parseUsdaSearch(json, head)).toEqual([
      { description: 'Apples, raw, with skin', macros: { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2 } },
    ])
  })
  it('en Foundation usa las kcal de Atwater (2047) si no hay 1008', () => {
    const json = { foods: [food('Apples, fuji, with skin, raw', [nutrient(2047, 64.7), nutrient(1003, 0.148), nutrient(1005, 15.7), nutrient(1004, 0.162)], 'Foundation')] }
    expect(parseUsdaSearch(json, head)[0]?.macros.kcal).toBe(64.7)
  })
  it('descarta los que no empiezan por el nombre buscado o no son crudos', () => {
    const json = {
      foods: [
        food('Rose-apples, raw', [nutrient(1008, 25), nutrient(1003, 0.6), nutrient(1005, 5.7), nutrient(1004, 0.3)]),
        food('Apples, canned, sweetened', [nutrient(1008, 67), nutrient(1003, 0.2), nutrient(1005, 17), nutrient(1004, 0.4)]),
        food('Apples, raw, with skin', [nutrient(1008, 52), nutrient(1003, 0.3), nutrient(1005, 13.8), nutrient(1004, 0.2)]),
      ],
    }
    expect(parseUsdaSearch(json, head).map((c) => c.description)).toEqual(['Apples, raw, with skin'])
  })
  it('descarta los incompletos o imposibles (suma > 100 g, kcal > 900)', () => {
    const json = {
      foods: [
        food('Apples, raw, a', [nutrient(1008, 52), nutrient(1003, 0.3), nutrient(1005, 13.8)]),
        food('Apples, raw, b', [nutrient(1008, 52), nutrient(1003, 60), nutrient(1005, 50), nutrient(1004, 0.2)]),
        food('Apples, raw, c', [nutrient(1008, 1200), nutrient(1003, 1), nutrient(1005, 1), nutrient(1004, 1)]),
      ],
    }
    expect(parseUsdaSearch(json, head)).toEqual([])
  })
  it('limita a 3 candidatos', () => {
    const many = Array.from({ length: 6 }, (_v, i) => food(`Apples, raw, ${i}`, [nutrient(1008, 52), nutrient(1003, 0.3), nutrient(1005, 13.8), nutrient(1004, 0.2)]))
    expect(parseUsdaSearch({ foods: many }, head)).toHaveLength(3)
  })
  it.each([null, undefined, 'x', {}, { foods: 'no' }])('forma ajena %j devuelve []', (input) => {
    expect(parseUsdaSearch(input, head)).toEqual([])
  })
})

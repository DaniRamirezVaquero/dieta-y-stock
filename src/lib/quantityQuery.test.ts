import { describe, expect, it } from 'vitest'
import { parseQuantityQuery } from './quantityQuery'

describe('parseQuantityQuery', () => {
  it.each([
    ['2 packs de agua', { quantity: 2, unit: 'pack', query: 'agua' }],
    ['1 botella de lejía', { quantity: 1, unit: 'botella', query: 'lejía' }],
    ['0,5 l de leche', { quantity: 0.5, unit: 'l', query: 'leche' }],
    ['1.5 litros leche', { quantity: 1.5, unit: 'l', query: 'leche' }],
    ['1/2 kg de arroz', { quantity: 0.5, unit: 'kg', query: 'arroz' }],
    ['½ caja de bolsas', { quantity: 0.5, unit: 'caja', query: 'bolsas' }],
    ['6 huevos', { quantity: 6, unit: null, query: 'huevos' }],
    ['3 rollos papel higiénico', { quantity: 3, unit: 'rollo', query: 'papel higiénico' }],
    ['  2   PACKS   de agua ', { quantity: 2, unit: 'pack', query: 'agua' }],
  ])('«%s»', (text, expected) => {
    expect(parseQuantityQuery(text)).toEqual(expected)
  })

  it.each(['agua', 'papel higiénico', '', '   ', '7up'])('«%s» no lleva cantidad', (text) => {
    expect(parseQuantityQuery(text)).toEqual({ quantity: null, unit: null, query: text.trim() })
  })

  it('si solo hay cantidad, o cantidad y unidad, busca el texto tal cual', () => {
    expect(parseQuantityQuery('2')).toEqual({ quantity: null, unit: null, query: '2' })
    expect(parseQuantityQuery('3 rollos')).toEqual({ quantity: null, unit: null, query: '3 rollos' })
    expect(parseQuantityQuery('2 de')).toEqual({ quantity: 2, unit: null, query: 'de' })
  })

  it('rechaza cantidades nulas o disparatadas', () => {
    expect(parseQuantityQuery('0 packs de agua').quantity).toBeNull()
    expect(parseQuantityQuery('99999 packs de agua').quantity).toBeNull()
    expect(parseQuantityQuery('1/0 agua').quantity).toBeNull()
  })
})

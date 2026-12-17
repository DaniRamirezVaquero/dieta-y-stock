import { describe, expect, it } from 'vitest'
import { searchSummary } from './foodNameSearch'

describe('searchSummary', () => {
  it('une alimentos propios y productos con plurales', () => {
    expect(searchSummary(2, 5)).toBe('2 alimentos tuyos y 5 productos de Mercadona')
    expect(searchSummary(1, 1)).toBe('1 alimento tuyo y 1 producto de Mercadona')
  })

  it('omite la parte que no tiene resultados', () => {
    expect(searchSummary(0, 3)).toBe('3 productos de Mercadona')
    expect(searchSummary(2, 0)).toBe('2 alimentos tuyos')
    expect(searchSummary(0, 0)).toBe('')
  })
})

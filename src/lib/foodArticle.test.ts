import { describe, expect, it } from 'vitest'
import { withArticle } from './foodArticle'

describe('withArticle', () => {
  it.each([
    ['Pollo', 'el pollo', 'del pollo'],
    ['Pechuga de pavo', 'la pechuga de pavo', 'de la pechuga de pavo'],
    ['Arroz', 'el arroz', 'del arroz'],
    ['Lentejas', 'las lentejas', 'de las lentejas'],
    ['Huevos', 'los huevos', 'de los huevos'],
    ['Leche entera', 'la leche entera', 'de la leche entera'],
  ])('%s', (name, plain, of) => {
    expect(withArticle(name)).toBe(plain)
    expect(withArticle(name, true)).toBe(of)
  })
})

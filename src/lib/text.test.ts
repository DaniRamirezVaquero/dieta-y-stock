import { describe, expect, it } from 'vitest'
import { matchesQuery, normalizeSearch, pluralizeUnit, shownQuantity, sentenceCase } from './text'

describe('normalizeSearch', () => {
  it('quita acentos y mayúsculas', () => {
    expect(normalizeSearch('  Plátano ')).toBe('platano')
  })
})

describe('matchesQuery', () => {
  it('ignora acentos y mayúsculas', () => {
    expect(matchesQuery('Plátano', 'platano')).toBe(true)
  })
  it('exige todas las palabras, en cualquier orden', () => {
    expect(matchesQuery('Pechuga de pollo', 'pollo pech')).toBe(true)
    expect(matchesQuery('Pechuga de pollo', 'pollo atun')).toBe(false)
  })
  it('una búsqueda vacía lo encuentra todo', () => {
    expect(matchesQuery('Pera', '')).toBe(true)
  })
})

describe('pluralizeUnit', () => {
  it.each([
    [1, 'lata', '1 lata'],
    [2, 'lata', '2 latas'],
    [3, 'cucharada', '3 cucharadas'],
    [2, 'ud', '2 ud'],
    [2, 'unidad', '2 unidades'],
    [1, 'ración', '1 ración'],
    [2, 'ración', '2 raciones'],
    [1.5, 'filete', '1½ filetes'],
    // Regresión: antes «0,3 aguacate»; las unidades van de ¼ en ¼.
    [0.25, 'aguacate', '¼ aguacate'],
    [0.5, 'aguacate', '½ aguacate'],
    [0.75, 'aguacate', '¾ aguacate'],
    [2.25, 'plátano', '2¼ plátanos'],
    [0.3, 'lata', '0,3 latas'],
    [0, 'lata', '0 latas'],
    [1, 'bandeja de 520 g', '1 bandeja de 520 g'],
    [2, 'bandeja de 520 g', '2 bandejas de 520 g'],
    [3, 'ración de 52,5 g', '3 raciones de 52,5 g'],
    [3, 'brik', '3 briks'],
    [2, 'pack', '2 packs'],
    [2, 'brik de 1000 g', '2 briks de 1000 g'],
    // Regresión: con un complemento («de 6 latas») solo cambia la primera palabra.
    [2, 'pack de 6 latas', '2 packs de 6 latas'],
    [3, 'Pack de 4 yogures', '3 packs de 4 yogures'],
    // Regresión: «14 Bandejas» salía con mayúscula junto a «1 kg».
    [14, 'Bandeja', '14 bandejas'],
    [1, 'Bandeja de 520 g', '1 bandeja de 520 g'],
    [2, 'Ud', '2 ud'],
    [2, 'Coca-Cola', '2 Coca-Colas'],
    [2, 'diente de ajo', '2 dientes de ajo'],
    [2, 'pack 6 latas', '2 packs 6 latas'],
    // Lo que ya acaba en -s no se vuelve a pluralizar.
    [2, 'nuggets', '2 nuggets'],
    // Regresión: un formato que acaba en cifra no se pluraliza («Pack-3es»).
    [23, 'Pack-3', '23 Pack-3'],
  ])('%d %s → %s', (count, unit, expected) => {
    expect(pluralizeUnit(count, unit)).toBe(expected)
  })
})

describe('shownQuantity', () => {
  // Mejora 129 revisada: se ve solo la unidad casera; los gramos van aparte, ocultos tras tocarla.
  it('la unidad casera se ve sola y los gramos quedan como equivalencia oculta, también con fracciones', () => {
    expect(shownQuantity(1.5, 'puñado', 45)).toEqual({ text: '1½ puñados', gramsText: '45 g' })
    expect(shownQuantity(0.5, 'cucharada', 7.5)).toEqual({ text: '½ cucharada', gramsText: '7,5 g' })
  })
  it('en gramos se ve como antes y sin gramos definidos no se inventa equivalencia', () => {
    expect(shownQuantity(100, null, 100)).toEqual({ text: '100 g', gramsText: null })
    expect(shownQuantity(2, 'puñado', null)).toEqual({ text: '2 puñados', gramsText: null })
  })
})

describe('sentenceCase', () => {
  it('pasa las mayúsculas del ticket a un nombre normal', () => {
    expect(sentenceCase('PECHUGA POLLO')).toBe('Pechuga pollo')
    expect(sentenceCase('  atun claro ')).toBe('Atun claro')
    expect(sentenceCase('')).toBe('')
  })
})

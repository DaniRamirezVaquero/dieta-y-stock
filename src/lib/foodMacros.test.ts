import { describe, expect, it } from 'vitest'
import { macrosLine } from './foodMacros'

describe('macrosLine', () => {
  it('formatea números del catálogo', () => {
    expect(macrosLine({ kcal: 61, protein: 3, carbs: 4.5, fat: 3 })).toBe('61 kcal · P 3 · H 4,5 · G 3')
  })
  it('acepta el texto de un borrador, con coma decimal', () => {
    expect(macrosLine({ kcal: '61', protein: '3,5', carbs: '4', fat: '' })).toBe('61 kcal · P 3,5 · H 4 · G 0')
  })
})

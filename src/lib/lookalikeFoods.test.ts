import { describe, expect, it } from 'vitest'
import { lookalikeFoods } from './lookalikeFoods'

const foods = [
  { id: '1', name: 'Pechuga de pavo en lonchas' },
  { id: '2', name: 'Huevos' },
  { id: '3', name: 'Pavo' },
  { id: '4', name: 'Arroz integral' },
  { id: '5', name: 'Pechuga de pollo' },
]

describe('lookalikeFoods', () => {
  it('detecta el exacto ignorando acentos, artículos y plural', () => {
    expect(lookalikeFoods('huevo', foods).exact?.id).toBe('2')
    expect(lookalikeFoods('  HUEVOS ', foods).exact?.id).toBe('2')
  })

  it('encuentra parecidos cuando el escrito está contenido en el existente', () => {
    const result = lookalikeFoods('pechuga pavo', foods)
    expect(result.exact).toBeNull()
    expect(result.similar.map((f) => f.id)).toEqual(['1', '3'])
  })

  it('encuentra parecidos cuando el existente está contenido en el escrito', () => {
    expect(lookalikeFoods('Pavo ahumado', foods).similar.map((f) => f.id)).toEqual(['3'])
  })

  it('no incluye el exacto en los parecidos', () => {
    const result = lookalikeFoods('pavo', foods)
    expect(result.exact?.id).toBe('3')
    expect(result.similar.map((f) => f.id)).toEqual(['1'])
  })

  it('respeta excludeId y limit', () => {
    expect(lookalikeFoods('pavo', foods, { excludeId: '3' }).exact).toBeNull()
    expect(lookalikeFoods('pavo', foods, { excludeId: '1' }).similar).toEqual([])
    expect(lookalikeFoods('pechuga', foods, { limit: 1 }).similar).toHaveLength(1)
  })

  it('no devuelve nada con menos de 3 caracteres útiles', () => {
    expect(lookalikeFoods('', foods)).toEqual({ exact: null, similar: [] })
    expect(lookalikeFoods('de la', foods)).toEqual({ exact: null, similar: [] })
    expect(lookalikeFoods('ar', foods)).toEqual({ exact: null, similar: [] })
  })

  it('no mezcla alimentos sin palabras en común', () => {
    expect(lookalikeFoods('Lentejas', foods)).toEqual({ exact: null, similar: [] })
  })
})

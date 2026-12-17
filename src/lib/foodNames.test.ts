import { describe, expect, it } from 'vitest'
import { foodKey, similarFoods } from '@/lib/foodNames'

const same = (a: string, b: string) => expect(foodKey(a)).toBe(foodKey(b))
const different = (a: string, b: string) => expect(foodKey(a)).not.toBe(foodKey(b))

describe('foodKey', () => {
  it('iguala singular y plural', () => same('Huevos', 'huevo'))
  it('iguala plurales en -es', () => {
    same('Limones', 'Limón')
    same('Panes', 'Pan')
  })
  it('iguala -ces con -z', () => same('Nueces', 'Nuez'))
  it('iguala -ces con -ce', () => {
    same('dulces', 'dulce')
    same('Pimientos dulces', 'Pimiento dulce')
  })
  it('iguala -z con su plural y no rompe maíz', () => {
    same('Arroces', 'Arroz')
    expect(foodKey('Maíz')).toBe('maic')
    expect(foodKey('dulces')).toBe('dulc')
    expect(foodKey('nueces')).toBe('nuec')
  })
  it('ignora artículos y «de»', () => same('Pechuga de pollo', 'Pechuga pollo'))
  it('ignora signos y espacios', () => same('Queso batido 0%', 'Queso  batido 0 %'))
  it('no singulariza palabras cortas', () => different('Té', 'Tés'))
  it('cae a normalizeSearch si solo hay stopwords', () => expect(foodKey('de la')).toBe('de la'))
  it('no junta alimentos distintos', () => {
    different('Pechuga de pollo', 'Pechuga de pavo')
    different('Pan', 'Pasta')
    different('Pera', 'Perejil')
    different('Nuez', 'Nata')
    different('Dulce', 'Dulzor')
  })
})

describe('similarFoods', () => {
  const pool = (names: string[]) => names.map((name, index) => ({ id: String(index), name }))

  it('sugiere los que comparten palabras', () => {
    const result = similarFoods('Pollo a la plancha', pool(['Pechuga de pollo', 'Arroz']))
    expect(result.map((food) => food.name)).toEqual(['Pechuga de pollo'])
  })
  it('respeta umbral y límite, ordenando por puntuación', () => {
    const candidates = pool(['Pollo frito', 'Pollo hervido', 'Pollo', 'Pollo crudo', 'Pollo asado casero', 'Arroz'])
    const result = similarFoods('Pollo asado', candidates)
    expect(result).toHaveLength(3)
    expect(result[0].name).toBe('Pollo asado casero')
  })
  it('excluye los de clave idéntica', () => expect(similarFoods('Huevos', pool(['Huevo']))).toEqual([]))
})

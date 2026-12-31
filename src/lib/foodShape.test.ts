import { describe, expect, it } from 'vitest'
import { foodShape, type FoodShapeKind } from './foodShape'

describe('foodShape', () => {
  it.each<[string, FoodShapeKind]>([
    ['Pechuga de pollo', 'fillet'],
    ['Filete de ternera', 'fillet'],
    ['Contramuslo de pollo deshuesado', 'fillet'],
    ['Salmón', 'fillet'],
    ['Pez espada', 'fillet'],
    ['Patatas pequeñas', 'chunks'],
    ['Gambones', 'chunks'],
    ['Albóndigas de ternera', 'balls'],
    ['Carne picada de ternera', 'balls'],
    ['Huevo', 'balls'],
    ['Huevos camperos', 'balls'],
    ['Arroz', 'grain'],
    ['Judías rojas', 'grain'],
    ['Lentejas', 'grain'],
    ['Judías verdes redondas', 'strips'],
    ['Fideos de arroz', 'strips'],
    ['Espaguetis', 'strips'],
    ['Pasta integral', 'strips'],
    ['Claras de huevo', 'generic'],
    ['Tortitas de arroz', 'generic'],
    ['Yogur griego', 'generic'],
  ])('%s → %s', (name, shape) => expect(foodShape(name, null).shape).toBe(shape))

  it('sin palabra conocida manda el tipo de principal', () => {
    expect(foodShape('Cosa rara', 'lean').shape).toBe('fillet')
    expect(foodShape('Cosa rara', 'bone_in').shape).toBe('fillet')
    expect(foodShape('Cosa rara', 'tuber').shape).toBe('chunks')
    expect(foodShape('Cosa rara', 'dry_carb').shape).toBe('grain')
    expect(foodShape('Cosa rara', 'egg').shape).toBe('balls')
    expect(foodShape('Cosa rara', 'dairy')).toEqual({ shape: 'generic', tone: 'neutral' })
  })

  it('da un tono acorde con el alimento', () => {
    expect(foodShape('Salmón', 'fatty').tone).toBe('pink')
    expect(foodShape('Judías verdes', null).tone).toBe('green')
    expect(foodShape('Arroz', 'dry_carb').tone).toBe('cream')
    expect(foodShape('Albóndigas', null).tone).toBe('brown')
    expect(foodShape('Tomate', null).tone).toBe('red')
    expect(foodShape('Pechuga de pollo', 'lean').tone).toBe('golden')
  })
})

import { describe, expect, it } from 'vitest'
import { food } from './dietTestKit'
import { GENERIC_FOODS, genericFor, groupOf, isGroupWord } from './genericFoods'

describe('groupOf', () => {
  it.each([
    ['Fruta de temporada', 'fruit'],
    ['Kiwis', 'fruit'],
    ['uvas', 'fruit'],
    ['Nueces', 'nuts'],
    ['nuez', 'nuts'],
    ['Frutos secos', 'nuts'],
    ['Semillas de chía', 'seeds'],
    ['Lechuga', 'greens'],
    ['Frutos rojos congelados', 'frozenFruit'],
    ['Pan de centeno', 'toastBread'],
  ])('%s → %s', (name, group) => {
    expect(groupOf(name)).toBe(group)
  })

  it.each(['Yogur natural', 'Queso fresco', 'Pechuga de pollo', 'Arroz', 'Tomate', 'Zumo de naranja', 'Limón'])(
    '%s no está en ningún grupo',
    (name) => {
      expect(groupOf(name)).toBeNull()
    },
  )

  it('cada genérico pertenece a su propio grupo', () => {
    for (const [group, name] of Object.entries(GENERIC_FOODS)) expect(groupOf(name)).toBe(group)
  })
})

describe('isGroupWord', () => {
  it.each(['Fruta', 'fruta de temporada', 'Fruto seco', 'semillas', 'Ensalada', 'ensalada verde', 'Fruta congelada'])(
    '%s nombra el grupo',
    (name) => {
      expect(isGroupWord(name)).toBe(true)
    },
  )

  it.each(['Manzana', 'Nueces', 'Pan integral', 'Frutos rojos', 'Semillas de chía', 'Yogur'])('%s es un alimento concreto', (name) => {
    expect(isGroupWord(name)).toBe(false)
  })
})

describe('genericFor', () => {
  it('encuentra el genérico por nombre sin distinguir mayúsculas ni plurales', () => {
    const foods = [food('f1', 'Manzana'), food('f2', 'FRUTA'), food('f3', 'Fruto seco')]
    expect(genericFor('fruit', foods)?.id).toBe('f2')
    expect(genericFor('nuts', foods)?.id).toBe('f3')
    expect(genericFor('seeds', foods)).toBeUndefined()
  })
})

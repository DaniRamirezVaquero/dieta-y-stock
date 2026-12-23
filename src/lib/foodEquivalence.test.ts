import { describe, expect, it } from 'vitest'

import { FOODS } from '@/test/dayFixtures'
import type { Food } from './foods'
import {
  acceptedSwaps,
  baseName,
  equivalentsOf,
  suggestEquivalent,
  wholeMealsCovered,
} from './foodEquivalence'

const food = (id: string, name: string, group: string | null = null): Food => ({ ...FOODS.whey, id, name, equivalenceGroup: group })

describe('baseName', () => {
  it('quita la forma y deja la base', () => {
    expect(baseName('Espárragos trigueros congelados')).toBe(baseName('Espárrago triguero'))
    expect(baseName('Judías verdes planas')).toBe(baseName('Judía verde redonda'))
    expect(baseName('Pimiento asado de bote')).toBe(baseName('Pimiento fresco'))
    expect(baseName('Pechuga de pollo')).not.toBe(baseName('Pechuga de pavo'))
  })
})

describe('equivalentes', () => {
  const fresh = food('a', 'Espárragos', 'g')
  const frozen = food('b', 'Espárragos congelados', 'g')
  const other = food('c', 'Pavo')
  const map = new Map([fresh, frozen, other].map((item) => [item.id, item]))

  it('sugiere juntar por nombre y lista los del grupo', () => {
    expect(suggestEquivalent('Espárrago de bote', map.values())?.id).toBe('a')
    expect(suggestEquivalent('Lentejas', map.values())).toBeNull()
    expect(suggestEquivalent('Espárragos', [fresh], 'a')).toBeNull()
    expect(equivalentsOf(fresh, map.values()).map((item) => item.id)).toEqual(['b'])
    expect(equivalentsOf(other, map.values())).toEqual([])
  })

  it('solo valen las sustituciones aceptadas y dentro del grupo', () => {
    const swaps = [
      { foodId: 'a', useFoodId: 'b', accepted: true, rejectedGrams: 0 },
      { foodId: 'b', useFoodId: 'a', accepted: false, rejectedGrams: 10 },
      { foodId: 'c', useFoodId: 'a', accepted: true, rejectedGrams: 0 },
    ]
    expect([...acceptedSwaps(swaps, map)]).toEqual([['a', 'b']])
  })
})

describe('wholeMealsCovered', () => {
  const uses = [
    { date: '2026-11-05', grams: 150 },
    { date: '2026-11-03', grams: 100 },
  ]

  it('cubre comidas enteras en orden de fecha', () => {
    expect(wholeMealsCovered(uses, 250, 0, 180)).toBe(100)
    expect(wholeMealsCovered(uses, 250, 0, 250)).toBe(250)
    expect(wholeMealsCovered(uses, 250, 0, 80)).toBe(0)
  })

  it('lo propio cubre primero', () => {
    expect(wholeMealsCovered(uses, 250, 100, 150)).toBe(150)
    expect(wholeMealsCovered(uses, 250, 130, 120)).toBe(120)
    expect(wholeMealsCovered([], 90, 0, 90)).toBe(90)
  })
})

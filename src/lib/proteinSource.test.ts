import { describe, expect, it } from 'vitest'
import { isProteinSource } from '@/lib/proteinSource'

describe('isProteinSource', () => {
  it.each([
    ['jamón serrano', 30.5, 241, true],
    ['huevo', 12.7, 141, true],
    ['queso fresco batido 0 %', 8, 46, true],
    ['crema de cacahuete', 25, 600, false],
    ['pan integral', 9, 240, false],
    ['mortadela de pavo', 21.8, 346, false],
    ['espinacas', 2.9, 23, false],
  ])('%s', (_, protein, kcal, expected) => {
    expect(isProteinSource({ protein, kcal })).toBe(expected)
  })
})

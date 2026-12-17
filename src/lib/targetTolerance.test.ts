import { describe, expect, it } from 'vitest'
import { PROTEIN_BELOW_TARGET_PCT, TARGET_TOLERANCE_PCT, belowProteinTarget, targetFit } from './targetTolerance'

describe('targetFit', () => {
  it('el margen es del 5 %', () => {
    expect(TARGET_TOLERANCE_PCT).toBe(5)
  })

  it.each([
    [1900, 'below'],
    [2018, 'within'],
    [2124, 'within'],
    [2230, 'within'],
    [2443, 'above'],
  ] as const)('%i kcal sobre 2.124 queda %s', (value, fit) => {
    expect(targetFit(value, 2124)).toBe(fit)
  })

  it('compara el porcentaje redondeado: un +5,3 % sigue dentro y un +5,5 % ya no', () => {
    expect(targetFit(2236, 2124)).toBe('within')
    expect(targetFit(2110, 2000)).toBe('above')
    expect(targetFit(1890, 2000)).toBe('below')
  })
})

describe('belowProteinTarget', () => {
  it('el margen por debajo es del 8 %', () => {
    expect(PROTEIN_BELOW_TARGET_PCT).toBe(8)
  })

  it.each([
    [141, true],
    [143, false],
    [148, false],
    [200, false],
  ])('%i g sobre 155: %s', (value, below) => {
    expect(belowProteinTarget(value, 155)).toBe(below)
  })
})

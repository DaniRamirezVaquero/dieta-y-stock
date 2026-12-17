import { describe, it, expect } from 'vitest'
import { formatQuarter, isQuarter, parseAmount, roundToQuarter, stepQuarter } from './fractions'

describe('quarter fractions', () => {
  it('formats quarter values', () => {
    expect(formatQuarter(0.25)).toBe('¼')
    expect(formatQuarter(0.5)).toBe('½')
    expect(formatQuarter(0.75)).toBe('¾')
    expect(formatQuarter(1.5)).toBe('1½')
    expect(formatQuarter(2.75)).toBe('2¾')
    expect(formatQuarter(2)).toBe('2')
    expect(formatQuarter(0.3)).toBeNull()
    expect(formatQuarter(0.2501)).toBe('¼')
  })

  it('rounds to the nearest quarter', () => {
    expect(roundToQuarter(0.3)).toBe(0.25)
    expect(roundToQuarter(0.4)).toBe(0.5)
    expect(roundToQuarter(1.12)).toBe(1)
  })

  it('checks quarter multiples with tolerance', () => {
    expect(isQuarter(0.25)).toBe(true)
    expect(isQuarter(0.259)).toBe(true)
    expect(isQuarter(0.3)).toBe(false)
  })

  it('parses decimal, glyph, and fraction amounts', () => {
    expect(parseAmount('1 1/2')).toBe(1.5)
    expect(parseAmount('1½')).toBe(1.5)
    expect(parseAmount('½')).toBe(0.5)
    expect(parseAmount('0,75')).toBe(0.75)
    expect(parseAmount('0.5')).toBe(0.5)
    expect(parseAmount(' 2 ')).toBe(2)
  })

  it('rejects empty and invalid amounts', () => {
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('abc')).toBeNull()
    expect(parseAmount('1/0')).toBeNull()
    expect(parseAmount('-1')).toBeNull()
  })

  it('steps strictly to the next quarter and respects the minimum', () => {
    expect(stepQuarter(0.3, 1)).toBe(0.5)
    expect(stepQuarter(0.3, -1)).toBe(0.25)
    expect(stepQuarter(0.25, -1)).toBe(0.25)
  })
})

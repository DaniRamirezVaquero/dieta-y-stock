import { describe, expect, it } from 'vitest'
import { formatDecimal, formatSigned, parseDecimal } from './decimal'

describe('parseDecimal', () => {
  it('acepta coma y punto decimal', () => {
    expect(parseDecimal('80,5')).toBe(80.5)
    expect(parseDecimal('80.5')).toBe(80.5)
  })

  it('ignora los espacios alrededor', () => {
    expect(parseDecimal('  80.5 ')).toBe(80.5)
  })

  it('devuelve null con vacío o texto', () => {
    expect(parseDecimal('')).toBeNull()
    expect(parseDecimal('   ')).toBeNull()
    expect(parseDecimal('abc')).toBeNull()
  })

  it('devuelve null con valores no finitos', () => {
    expect(parseDecimal('Infinity')).toBeNull()
  })
})

describe('formatDecimal', () => {
  it('usa coma decimal', () => {
    expect(formatDecimal(82.4)).toBe('82,4')
  })

  it('agrupa los miles incluso con cuatro cifras', () => {
    expect(formatDecimal(1928, 0)).toBe('1.928')
  })

  it('limita los decimales', () => {
    expect(formatDecimal(1.2345, 2)).toBe('1,23')
    expect(formatDecimal(64)).toBe('64')
  })
})

describe('formatSigned', () => {
  it('lleva signo, coma y cifras fijas; el cero redondeado no lleva signo', () => {
    expect(formatSigned(-0.32, 2)).toBe('−0,32')
    expect(formatSigned(0.1)).toBe('+0,1')
    expect(formatSigned(-0.04, 1)).toBe('0,0')
    expect(formatSigned(-1, 0)).toBe('−1')
    expect(formatSigned(-1234.5, 1)).toBe('−1.234,5')
  })
})

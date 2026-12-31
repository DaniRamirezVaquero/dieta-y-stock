import { describe, expect, it } from 'vitest'
import { scrapSinceText } from './scrapText'

describe('scrapSinceText', () => {
  const today = '2026-12-31'
  it('hoy, ayer, día de la semana y, de hace más de una semana, con mes', () => {
    expect(scrapSinceText('2026-12-31T09:00:00Z', today)).toBe('Desde hoy')
    expect(scrapSinceText('2026-12-30T09:00:00Z', today)).toBe('Desde ayer')
    expect(scrapSinceText('2026-12-28T09:00:00Z', today)).toBe('Desde el lunes 28')
    expect(scrapSinceText('2026-12-12T09:00:00Z', today)).toBe('Desde el 12 de diciembre')
  })

  it('cuenta el día en Madrid', () => {
    expect(scrapSinceText('2026-12-30T23:30:00Z', today)).toBe('Desde hoy')
  })
})

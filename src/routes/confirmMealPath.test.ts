import { describe, expect, it } from 'vitest'
import { confirmMealPath, FOR_ME } from './paths'

describe('confirmMealPath', () => {
  it('sin opciones va a la comida', () => {
    expect(confirmMealPath('2026-11-03', 'lunch')).toBe('/comida/2026-11-03/lunch')
  })

  it('«fuera» y «otra cosa» llevan ?como=', () => {
    expect(confirmMealPath('2026-11-03', 'lunch', { mode: 'fuera' })).toBe('/comida/2026-11-03/lunch?como=fuera')
    expect(confirmMealPath('2026-11-03', 'lunch', { mode: 'otra', person: FOR_ME })).toBe('/comida/2026-11-03/lunch?como=otra&para=yo')
  })

  it('editar lleva ?editar=1 con la persona', () => {
    expect(confirmMealPath('2026-11-03', 'dinner', { person: 'u2', edit: true })).toBe('/comida/2026-11-03/dinner?para=u2&editar=1')
  })
})

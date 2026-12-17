import { describe, expect, it } from 'vitest'
import { sameUnit } from './unitNames'

describe('sameUnit', () => {
  it('iguala plurales, acentos y las formas de contar piezas', () => {
    expect(sameUnit('Puñado', 'puñados')).toBe(true)
    expect(sameUnit('cucharada', 'Cucharadas')).toBe(true)
    expect(sameUnit('ud', 'unidades')).toBe(true)
    expect(sameUnit('Pieza', 'uds')).toBe(true)
    expect(sameUnit('ud.', 'unidad')).toBe(true)
  })

  it('no mezcla medidas distintas', () => {
    expect(sameUnit('cucharada', 'cucharadita')).toBe(false)
    expect(sameUnit('taza', 'ud')).toBe(false)
    expect(sameUnit('mini bocadillo', 'bocadillo')).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { amountText, usedNotice } from './stockUse'

const huevo = { name: 'huevo', grams: 60 }

describe('amountText', () => {
  it('gramos, nunca kilos', () => {
    expect(amountText(1420, null)).toBe('1.420 g')
  })
  it('en la unidad, con cuartos, y en gramos si no llega a ¼', () => {
    expect(amountText(90, huevo)).toBe('1½ huevos')
    expect(amountText(1, huevo)).toBe('1 g')
  })
})

describe('usedNotice', () => {
  it('cuenta lo usado y lo que queda', () => {
    expect(usedNotice('Pechuga', 100, 100, null, 80)).toBe('Usados 100 g de pechuga. Quedan 80 g en ese envase.')
    expect(usedNotice('Huevo', 60, 60, huevo, 120)).toBe('Huevo: usado 1 huevo. Quedan 120 g en ese envase.')
  })
  it('dice que el envase queda acabado', () => {
    expect(usedNotice('Pechuga', 180, 180, null, 0)).toBe('Usados 180 g de pechuga. Ese envase queda acabado.')
  })
  it('avisa si salió menos de lo pedido o nada', () => {
    expect(usedNotice('Pechuga', 120, 200, null, 0)).toBe('En ese envase solo quedaban 120 g: apuntado lo que había.')
    expect(usedNotice('Pechuga', 0, 200, null, 0)).toBe('En ese envase ya no quedaba nada de pechuga.')
  })
})

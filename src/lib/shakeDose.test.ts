import { describe, expect, it } from 'vitest'
import { makeFood, makeProfile, FOODS } from '@/test/dayFixtures'
import { shakeDoseFor, shakeDoses } from './shakeDose'

const profile = (extra: Parameters<typeof makeProfile>[1] = {}) =>
  makeProfile('u', { shakeEnabled: true, shakeFoodId: FOODS.whey.id, ...extra })
const powder = (proteinPer100: number) =>
  makeFood(`whey${proteinPer100}`, 'Whey', 400, proteinPer100, 0, 0, {
    units: [{ id: 'scoop', name: 'cacito', grams: 30 }], portionUnitId: 'scoop',
  })
const whey75 = powder(75)

describe('dosis del batido en gramos', () => {
  it('va de 5 en 5 g entre 20 y 40 g de proteína, aunque el alimento tenga cacito', () => {
    expect(shakeDoses(profile(), whey75).map((dose) => dose.grams)).toEqual([25, 30, 35, 40, 45, 50])
    expect(shakeDoses(profile(), whey75)[0]).toEqual({ foodId: whey75.id, grams: 25, protein: 18.75 })
  })

  it('los gramos dependen de la proteína del polvo y nunca pasan de 40 g de proteína', () => {
    expect(shakeDoses(profile(), powder(90)).map((dose) => dose.grams)).toEqual([20, 25, 30, 35, 40])
    expect(shakeDoses(profile(), powder(50)).map((dose) => dose.grams)).toEqual([40, 45, 50, 55, 60, 65, 70, 75, 80])
  })

  it.each([
    [0, 25],
    [10, 25],
    [20, 30],
    [30, 40],
    [37, 50],
    [80, 50],
  ])('si faltan %s g de proteína propone %s g de polvo', (needed, grams) => {
    expect(shakeDoseFor(profile(), whey75, needed)?.grams).toBe(grams)
  })

  it('con un alimento poco proteico no pasa de 500 g', () => {
    expect(shakeDoses(profile(), powder(4)).map((dose) => dose.grams)).toEqual([500])
    expect(shakeDoseFor(profile(), powder(0.5), 30)?.grams).toBe(500)
    expect(shakeDoseFor(profile(), powder(10), 40)?.grams).toBe(400)
  })

  it('devuelve null si el batido está desactivado, no hay alimento o no tiene proteína', () => {
    expect(shakeDoseFor(profile({ shakeEnabled: false }), whey75, 20)).toBeNull()
    expect(shakeDoseFor(profile(), undefined, 20)).toBeNull()
    expect(shakeDoseFor(profile(), powder(0), 20)).toBeNull()
  })
})

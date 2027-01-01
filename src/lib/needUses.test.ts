import { describe, expect, it } from 'vitest'
import { describeUse, sortUses } from './needUses'

const use = { date: '2026-12-16', meal: 'lunch' as const, dishName: 'Pechuga a la plancha', grams: 350 }

describe('describeUse', () => {
  it('pone el corte entre paréntesis junto al plato', () => {
    expect(describeUse({ ...use, prep: 'en filetes' }).what).toBe('Pechuga a la plancha (en filetes)')
  })

  it('sin corte guardado, solo el plato', () => {
    expect(describeUse(use).what).toBe('Pechuga a la plancha')
    expect(describeUse({ ...use, prep: null }).what).toBe('Pechuga a la plancha')
  })

  it('el batido no lleva corte', () => {
    expect(describeUse({ ...use, dishName: null, prep: 'en polvo' }).what).toBe('Batido')
  })

  it('el gramaje no cambia', () => {
    expect(describeUse({ ...use, prep: 'en filetes' }).amount).toBe('350 g')
  })
})

describe('sortUses', () => {
  it('ordena por día y por comida', () => {
    const sorted = sortUses([
      { ...use, date: '2026-12-17', dishName: 'B' },
      { ...use, meal: 'dinner' as const, dishName: 'C' },
      { ...use, dishName: 'A' },
    ])
    expect(sorted.map((entry) => entry.dishName)).toEqual(['A', 'C', 'B'])
  })
})

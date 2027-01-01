import { describe, expect, it } from 'vitest'
import { describeUse, mealsSummary, sortUses } from './needUses'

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

describe('mealsSummary', () => {
  // 2027-01-04 es lunes.
  const today = '2027-01-04'
  const use = (date: string, meal: 'lunch' | 'dinner', dishName: string | null = 'Plato') => ({ date, meal, dishName, grams: 100 })

  it('no dice nada sin comidas', () => {
    expect(mealsSummary([], today)).toBeNull()
  })

  it('una, dos y tres o más, en orden de fecha y sin repetir', () => {
    expect(mealsSummary([use('2027-01-05', 'dinner')], today)).toBe('1 comida: mar cena')
    expect(mealsSummary([use('2027-01-08', 'lunch'), use('2027-01-05', 'dinner'), use('2027-01-05', 'dinner', 'Otro')], today)).toBe(
      '2 comidas: mar cena y vie almuerzo',
    )
    expect(
      mealsSummary([use('2027-01-04', 'dinner'), use('2027-01-06', 'lunch'), use('2027-01-07', 'lunch'), use('2027-01-08', 'dinner')], today),
    ).toBe('4 comidas: lun cena, mié almuerzo y 2 más')
  })

  it('dice que es batido si es la única', () => {
    expect(mealsSummary([use('2027-01-05', 'lunch', null)], today)).toBe('1 comida: mar almuerzo (batido)')
  })

  it('a una semana o más lleva el día del mes', () => {
    expect(mealsSummary([use('2027-01-12', 'dinner')], today)).toBe('1 comida: mar 12 cena')
  })
})

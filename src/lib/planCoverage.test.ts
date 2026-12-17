import { describe, expect, it } from 'vitest'
import { PLAN_KCAL_GAP_PCT, planKcalGap } from './planCoverage'

describe('planKcalGap', () => {
  const macros = (kcal: number) => ({ kcal, protein: 0, carbs: 0, fat: 0 })

  it('no dice nada si el plan queda menos de un 10 % por debajo, llega o se pasa', () => {
    expect(PLAN_KCAL_GAP_PCT).toBe(10)
    expect(planKcalGap(macros(1850), macros(2000))).toBeNull()
    expect(planKcalGap(macros(2000), macros(2000))).toBeNull()
    expect(planKcalGap(macros(2400), macros(2000))).toBeNull()
  })

  it('justo en el 10 % tampoco, sin que el redondeo de coma flotante lo cuele', () => {
    expect(planKcalGap(macros(1800), macros(2000))).toBeNull()
    expect(planKcalGap(macros(1980), macros(2200))).toBeNull()
  })

  it('con más hueco, lo devuelve redondeado a la decena', () => {
    expect(planKcalGap(macros(1760), macros(2000))).toBe(240)
    expect(planKcalGap(macros(1754), macros(2000))).toBe(250)
  })

  it('sin objetivo no hay hueco', () => {
    expect(planKcalGap(macros(0), macros(0))).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import type { DietSummary } from '@/lib/diets'
import { currentDiet, needsNewDiet } from './planDiet'

const summary = (startsOn: string, rest: Partial<DietSummary> = {}): DietSummary => ({
  id: startsOn,
  name: startsOn,
  startsOn,
  firstMeal: 'breakfast',
  rotationWeeks: 2,
  weekShifts: [],
  ...rest,
})

describe('currentDiet', () => {
  it('acaba al terminar su primera vuelta y avisa a 3 días', () => {
    const found = currentDiet([summary('2026-12-28')], '2027-01-07')!
    expect(found).toMatchObject({ week: 2, endsOn: '2027-01-10', over: false, daysLeft: 3 })
    expect(needsNewDiet(found)).toBe(true)
    expect(needsNewDiet(currentDiet([summary('2026-12-28')], '2027-01-06')!)).toBe(false)
  })

  it('pasada la vuelta sigue vigente y pide la nueva', () => {
    const found = currentDiet([summary('2026-12-28')], '2027-01-12')!
    expect(found).toMatchObject({ endsOn: '2027-01-10', over: true, daysLeft: null })
    expect(needsNewDiet(found)).toBe(true)
  })

  it('con otra importada acaba la víspera y no avisa', () => {
    const found = currentDiet([summary('2026-12-28'), summary('2027-01-11')], '2027-01-09')!
    expect(found).toMatchObject({ endsOn: '2027-01-10', daysLeft: null })
    expect(needsNewDiet(found)).toBe(false)
  })

  it('un cambio de semana mueve el final', () => {
    const diet = summary('2026-12-28', { weekShifts: [{ fromMonday: '2027-01-04', week: 1 }] })
    expect(currentDiet([diet], '2027-01-07')!.endsOn).toBe('2027-01-17')
  })

  it('sin ninguna empezada no hay dieta actual', () => {
    expect(currentDiet([summary('2027-02-01')], '2027-01-07')).toBeNull()
  })
})

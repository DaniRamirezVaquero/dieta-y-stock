import { describe, expect, it } from 'vitest'
import { dietsWithPlanRecords } from './dietWeekImpact'
import type { PlanDay, PlannedMeal } from './planResolve'
import { summary } from '@/test/dayFixtures'

const meal = (dietId: string, extra: Partial<PlannedMeal> = {}): PlannedMeal =>
  ({ date: '2026-11-09', meal: 'breakfast', diet: summary(dietId, '2026-11-02'), isDefault: true, batchId: null, personOptions: {}, ...extra }) as PlannedMeal
const day = (...meals: PlannedMeal[]): PlanDay => ({ date: '2026-11-09', weekday: 1, meals })

describe('dietsWithPlanRecords', () => {
  it('sin elecciones ni tandas no hay dietas afectadas', () => {
    expect(dietsWithPlanRecords([day(meal('a'), meal('a'))])).toEqual([])
  })
  it('cuenta una elección guardada o una comida en tanda, una vez por dieta', () => {
    const days = [day(meal('a', { isDefault: false }), meal('a', { batchId: 'b1' }), meal('b'))]
    expect(dietsWithPlanRecords(days)).toEqual(['a'])
  })
  it('cuenta una opción por persona', () => {
    const own = meal('a', { personOptions: { u2: {} as never } })
    expect(dietsWithPlanRecords([day(own)])).toEqual(['a'])
  })
  it('separa las dietas', () => {
    expect(dietsWithPlanRecords([day(meal('a', { isDefault: false }), meal('b', { batchId: 'b1' }))])).toEqual(['a', 'b'])
  })
})

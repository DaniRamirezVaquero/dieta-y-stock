import { describe, expect, it } from 'vitest'
import { DAY, dayData } from '@/test/dayData'
import { dishItem, FOODS, ingredient, makeDiet, makeDish, option, slot } from '@/test/dayFixtures'
import { buildDayView } from '@/lib/dayView'
import { fixedByPerson } from './fixedByPerson'

describe('fixedByPerson', () => {
  it('dos líneas fijas iguales no se funden en una', () => {
    const pan = () => ingredient(FOODS.pan, { amount: 60, basis: 'serving' })
    const dishes = [makeDish('d-a', 'A', [pan()]), makeDish('d-b', 'B', [pan(), { ...pan(), id: 'i-otro' }])]
    const diet = makeDiet('d1', '2026-10-26', [slot('lunch', [option('A y B', dishes.map(dishItem))])])
    const view = buildDayView(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes }), DAY)
    const lines = fixedByPerson(view.menu[0], view.people, view.catalog)
    expect(lines).toHaveLength(3)
    expect(lines.every((line) => line.only === undefined)).toBe(true)
  })
})

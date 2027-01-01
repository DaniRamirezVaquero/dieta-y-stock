import { describe, expect, it } from 'vitest'
import { buildDayView, homePortions } from '@/lib/dayView'
import { projectedDay } from '@/lib/dayProjection'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, foodItem, option, slot } from '@/test/dayFixtures'
import { optionKcal, rebalance } from './switchKcal'

const [first, second] = Object.values(FOODS)

function twoBreakfasts() {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const options = [option('Poca cosa', [foodItem(first, 20)]), option('Mucha cosa', [foodItem(second, 400)])]
  const two = { ...diet, slots: [...diet.slots.filter((item) => item.meal !== 'breakfast'), slot('breakfast', options)] }
  return { options, data: dayData({ diets: [two], dietsById: new Map([[two.id, two]]) }) }
}

describe('kcal de cada opción y reparto (issue 303)', () => {
  const { options, data } = twoBreakfasts()
  const view = buildDayView(data, DAY)
  const me = view.people[0]

  it('las kcal de cada opción son las de la tarjeta después de elegirla', () => {
    for (const option of options) {
      const chosen = view.people.map((person) => ({
        ...person,
        planMenu: person.planMenu.map((entry) => (entry.meal === 'breakfast' ? { ...entry, option } : entry)),
      }))
      const after = homePortions({ ...view, people: chosen }, chosen[0], 'breakfast')!
      expect(optionKcal(view, me, 'breakfast', option)).toBe(Math.round(after.meals.breakfast!.macros.kcal))
    }
  })

  it('volver a la opción de antes no deja línea', () => {
    const origin = { optionId: view.menu.find((entry) => entry.meal === 'breakfast')!.option!.id, userId: null }
    expect(rebalance(view, [], DAY, 'breakfast', origin, view.people)).toEqual([])
  })

  it('dice qué comidas pendientes se mueven 10 kcal o más', () => {
    const shown = view.menu.find((entry) => entry.meal === 'breakfast')!.option!
    const other = options.find((option) => option.id !== shown.id)!
    const lines = rebalance(view, [], DAY, 'breakfast', { optionId: other.id, userId: 'u1' }, view.people)
    for (const move of lines.flatMap((line) => line.moves)) expect(Math.abs(move.to - move.from)).toBeGreaterThanOrEqual(10)
    expect(lines.map((line) => line.userId)).toEqual(['u1'])
  })

  it('confirmar lo planificado no cambia la cifra del plan, aunque caiga en ,5', () => {
    const person = {
      ...me,
      portions: {
        ...me.portions!,
        planned: { kcal: 1000.5, protein: 0.3, carbs: 0, fat: 0 },
        meals: { ...me.portions!.meals, lunch: { ...me.portions!.meals.lunch!, macros: { kcal: 333.35, protein: 0.1, carbs: 0, fat: 0 } } },
      },
    }
    const logged = [
      { date: DAY, meal: 'lunch' as const, missing: [], logs: [{ userId: 'u1', status: 'eaten' as const, awaySize: null, macros: person.portions.meals.lunch.macros }] },
    ]
    expect(Math.round(projectedDay(view, person, logged, DAY).kcal)).toBe(Math.round(projectedDay(view, person, [], DAY).kcal))
  })
})

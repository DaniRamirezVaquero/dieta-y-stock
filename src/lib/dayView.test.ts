import { describe, expect, it } from 'vitest'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { FOODS, option } from '@/test/dayFixtures'
import { buildDayView, mealGroups } from './dayView'

describe('buildDayView', () => {
  it('calcula las cantidades de cada persona con perfil y medida', () => {
    const view = buildDayView(dayData(), DAY)
    expect(view.people.map((item) => item.member.displayName)).toEqual(['Daniel', 'Laura'])
    expect(view.people.every((item) => item.portions !== null)).toBe(true)
    expect(view.people.map((item) => item.person)).toEqual([1, 2])
    expect(view.hasDiets).toBe(true)
    expect(view.menu.length).toBeGreaterThan(0)
  })

  it('una persona sin medida no tiene cantidades', () => {
    const view = buildDayView(dayData({ measurements: [] }), DAY)
    expect(view.people.every((item) => item.portions === null)).toBe(true)
    expect(view.people.every((item) => item.status.status !== 'ready')).toBe(true)
  })

  it('lo que una persona hace fuera es comida libre para ella y se anota en su vista', () => {
    const base = dayData()
    const lunch = buildDayView(base, DAY).menu.find((entry) => entry.meal === 'lunch')
    expect(lunch).toBeDefined()
    const view = buildDayView(
      dayData({ plan: { ...base.plan, away: [{ date: DAY, meal: 'lunch', userId: 'u1' }] } }),
      DAY,
    )
    const [daniel, laura] = view.people
    expect(daniel.awayMeals).toEqual(['lunch'])
    expect(laura.awayMeals).toEqual([])
    expect(daniel.portions?.meals.lunch).toBeUndefined()
    expect(laura.portions?.meals.lunch).toBeDefined()
  })

  it('sin dietas, el día queda vacío y sin etiqueta', () => {
    const view = buildDayView(dayData({ diets: [], dietsById: new Map() }), DAY)
    expect(view.hasDiets).toBe(false)
    expect(view.menu).toEqual([])
    expect(view.dietLabel).toBeNull()
  })

  it('etiqueta la semana de la rotación solo en dietas con más de una', () => {
    const view = buildDayView(dayData(), DAY)
    expect(view.dietLabel).toBe(view.menu[0].diet.name)
  })
})

describe('buildDayView: las dos sustituyen la comida por el batido (fase 36 H)', () => {
  it('van en un solo grupo aunque tuvieran opciones distintas', () => {
    const base = dayData()
    const diet = base.dietsById.get('d1')!
    const snack = diet.slots.find((item) => item.meal === 'snack')!
    const other = option('Fruta', [])
    const options = [snack.options[0], other]
    const withTwo = { ...diet, slots: diet.slots.map((item) => (item === snack ? { ...snack, options, allOptions: options } : item)) }
    const profiles = [DANIEL_PROFILE, LAURA_PROFILE].map((profile) => ({
      ...profile,
      proteinGPerKg: 4,
      shakeEnabled: true,
      shakeFoodId: FOODS.whey.id,
      shakeReplacesMeal: true,
    }))
    const view = buildDayView(
      dayData({
        profiles,
        diets: [withTwo],
        dietsById: new Map([[withTwo.id, withTwo]]),
        plan: {
          ...base.plan,
          choices: [{ date: DAY, meal: 'snack', optionId: options[0].id }],
          personChoices: [{ date: DAY, meal: 'snack', userId: 'u2', optionId: other.id }],
        },
      }),
      DAY,
    )
    expect(mealGroups(view, 'snack')).toHaveLength(1)
  })
})


import { describe, expect, it } from 'vitest'
import { draftFromDiet, pickMainOption } from '@/lib/dietChoices'
import type { ChoiceMatch } from '@/lib/dietChoicesMatch'
import { droppedChoices, startFromPlan, type PlannedChoice } from '@/lib/dietChoicesPlan'
import type { Diet, DietOption, DietSlot } from '@/lib/diets'

const option = (id: string, selected = true): DietOption =>
  ({ id, name: id, selected, own: false, archived: false, items: [], itemGroups: [] }) as unknown as DietOption
const slot = (id: string, meal: DietSlot['meal'], options: DietOption[]): DietSlot =>
  ({ id, meal, week: null, weekday: null, isFree: false, options, allOptions: options }) as DietSlot
const dietWith = (...slots: DietSlot[]): Diet =>
  ({ slots, breakfastDrink: { coffeeFoodId: null, milkFoodId: null, milkGrams: 150, chosen: true } }) as unknown as Diet
const choice = (date: string, optionId: string, personal = false): PlannedChoice => ({ date, optionId, personal })

const lunch = slot('s1', 'lunch', [option('pollo'), option('merluza'), option('huevos')])
const diet = dietWith(lunch)

describe('startFromPlan', () => {
  it('marca lo elegido en Plan para el día más cercano', () => {
    const start = startFromPlan(diet, draftFromDiet(diet), null, [choice('2027-01-02', 'huevos'), choice('2027-01-01', 'merluza')])

    expect(start.base.options).toMatchObject({ pollo: false, merluza: true, huevos: false })
    expect([...start.planSlots]).toEqual(['s1'])
  })

  it('manda sobre la propuesta de la dieta anterior y la saca de su resumen', () => {
    const draft = draftFromDiet(diet)
    const match: ChoiceMatch = { draft, origins: { s1: 'previous' }, total: 1, matched: 1 }

    const start = startFromPlan(diet, draft, match, [choice('2027-01-01', 'huevos')])

    expect(start.base.options.huevos).toBe(true)
    expect(start.match).toBeNull()
  })

  it('sin elecciones en Plan, o solo de una persona, no cambia nada', () => {
    const draft = draftFromDiet(diet)

    expect(startFromPlan(diet, draft, null, []).base).toEqual(draft)
    expect(startFromPlan(diet, draft, null, [choice('2027-01-01', 'huevos', true)]).base).toEqual(draft)
  })

  it('en el desayuno vuelve a marcar lo elegido que la propuesta dejaba fuera', () => {
    const breakfast = slot('s2', 'breakfast', [option('tostada'), option('yogur')])
    const light = dietWith(breakfast)
    const proposal = draftFromDiet(light)
    proposal.options.yogur = false

    expect(startFromPlan(light, proposal, null, [choice('2027-01-01', 'yogur')]).base.options.yogur).toBe(true)
  })
})

describe('droppedChoices', () => {
  const choices = [choice('2027-01-01', 'merluza'), choice('2027-01-03', 'huevos'), choice('2027-01-04', 'huevos', true)]

  it('dice qué días de Plan cambiarían al guardar', () => {
    const draft = pickMainOption(draftFromDiet(diet), lunch, 'merluza')

    expect(droppedChoices(diet, draft, lunch, choices)).toEqual([{ name: 'huevos', dates: ['2027-01-03', '2027-01-04'] }])
  })

  it('nada si lo elegido sigue marcado', () => {
    const draft = pickMainOption(draftFromDiet(diet), lunch, 'merluza')

    expect(droppedChoices(diet, draft, lunch, choices.slice(0, 1))).toEqual([])
  })
})

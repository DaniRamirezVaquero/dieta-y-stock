import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { MealLog } from '@/lib/mealLogs'
import { DAY, dayData } from '@/test/dayData'
import { atePlan, loggedState, personMealState } from './personState'

const view = buildDayView(dayData(), DAY)
const [daniel] = view.people
const lunch = view.menu.find((entry) => entry.meal === 'lunch')!
const macros = { kcal: 850.4, protein: 40, carbs: 90, fat: 30 }
const log = (status: MealLog['status'], more: Partial<MealLog> = {}): MealLog => ({ userId: 'u1', status, awaySize: null, macros, fromPot: false, ...more })
const stateOf = (person: typeof daniel, first = false) => personMealState({ person, entry: lunch, menu: view.menu, log: undefined, first })

describe('loggedState', () => {
  it('habla en tercera persona y, en «Mi día», en primera', () => {
    expect(loggedState(log('eaten'), false)).toMatchObject({ kind: 'eaten', text: 'comió', kcal: 850 })
    expect(loggedState(log('eaten'), true).text).toBe('Comí')
    expect(loggedState(log('skipped'), true).text).toBe('Me la salté')
    expect(loggedState(log('adjusted'), true).text).toBe('Ajustada')
    expect(loggedState(log('other'), false)).toMatchObject({ kind: 'other', text: 'otra cosa' })
  })

  it('lo apuntado solo lo dice; lo resuelto por el plan no enseña cifras', () => {
    expect(loggedState(log('eaten', { autoConfirmed: true }), false).text).toBe('comió · apuntada sola')
    expect(loggedState(log('away', { auto: true }), false)).toMatchObject({ text: 'fuera · estaba planificado', kcal: null })
  })

  it('con estimación escrita no dice el tamaño y lleva desglose y nota', () => {
    const state = loggedState(log('away', { awaySize: 'normal', estimate: { text: 'Pizza', source: 'google' } }), false)
    expect(state).toMatchObject({ text: 'fuera', estimated: true, note: 'Pizza', macros })
  })

  it('con tamaños dice cuál', () => {
    const state = loggedState(log('free', { awaySize: 'heavy', estimate: { text: 'Pizza', source: 'sizes' } }), false)
    expect(state).toMatchObject({ text: 'libre (copiosa)', estimated: false, macros: null, note: 'Pizza' })
  })
})

describe('personMealState sin registro', () => {
  it('pendiente, fuera según el plan, aligerada, cena ligera y sin plan', () => {
    expect(stateOf(daniel)).toMatchObject({ kind: 'pending', text: 'pendiente' })
    expect(stateOf({ ...daniel, awayMeals: ['lunch'] }, true)).toMatchObject({ kind: 'away', text: 'Como fuera' })
    expect(stateOf({ ...daniel, lightened: ['lunch'] })).toMatchObject({ kind: 'light', text: 'aligerada' })
    expect(stateOf({ ...daniel, substituted: ['lunch'] })).toMatchObject({ kind: 'light', text: 'cena ligera' })
    expect(stateOf({ ...daniel, awayMeals: view.menu.map((entry) => entry.meal) })).toMatchObject({ kind: 'pending', text: 'sin plan' })
  })

  it('solo «comió» y «ajustada» cuentan como comer el plato', () => {
    expect([atePlan(log('eaten')), atePlan(log('adjusted')), atePlan(log('other')), atePlan(undefined)]).toEqual([true, true, false, false])
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { diet, option, slot } from './planTestKit'

const mocks = vi.hoisted(() => ({
  fetchDiets: vi.fn(),
  fetchDiet: vi.fn(),
  fetchPlanRecords: vi.fn(),
  fetchManualAway: vi.fn(),
  fetchMembers: vi.fn(),
  fetchDishes: vi.fn(),
  fetchMealConfirmations: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  fetchDiets: mocks.fetchDiets,
  fetchDiet: mocks.fetchDiet,
}))
vi.mock('@/lib/plan', () => ({ fetchPlanRecords: mocks.fetchPlanRecords, fetchManualAway: mocks.fetchManualAway }))
vi.mock('@/lib/household', () => ({ fetchMembers: mocks.fetchMembers }))
vi.mock('@/lib/dishes', () => ({ fetchDishes: mocks.fetchDishes }))
vi.mock('@/lib/mealLogs', () => ({ fetchMealConfirmations: mocks.fetchMealConfirmations }))

import type { PlanRecords } from './planResolve'
import { applyAway, applyChoiceChanges, applyManualAway, applyPersonChoices, loadPlanWeek, restoreMeal, withRecords } from './planWeek'

const MONDAY = '2026-11-02'
const ok = (data: unknown) => ({ data, error: null })
const fail = { data: null, error: { message: 'x' } }
const summary = (id: string, startsOn: string) => ({
  id,
  name: id,
  startsOn,
  firstMeal: 'breakfast' as const,
  rotationWeeks: 1 as const,
  weekShifts: [],
})
const withMeal = (id: string, startsOn: string) =>
  diet(id, startsOn, [slot(`s-${id}`, 'lunch', null, null, [option(`o-${id}`, id), option(`o-${id}-2`, `${id}2`)])])

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
  mocks.fetchMealConfirmations.mockResolvedValue(ok([]))
  mocks.fetchManualAway.mockResolvedValue(ok([]))
  mocks.fetchPlanRecords.mockResolvedValue(ok({ personChoices: [], choices: [], away: [], batches: [] }))
  mocks.fetchMembers.mockResolvedValue(
    ok([
      { userId: 'u1', role: 'admin', displayName: 'Daniel', color: 'p1' },
      { userId: 'u2', role: 'member', displayName: 'Ana', color: 'p2' },
    ]),
  )
  mocks.fetchDishes.mockResolvedValue(
    ok([{ id: 'd1', name: 'Curry', batchFriendly: true, fridgeDays: 3, steps: [], ingredients: [] }]),
  )
  mocks.fetchDiets.mockResolvedValue(ok([summary('a', '2026-10-26')]))
  mocks.fetchDiet.mockImplementation(async (id: string) => ok(withMeal(id, '2026-10-26')))
})

describe('applyPersonChoices', () => {
  const lunch = { date: '2026-11-02', meal: 'lunch' as const }
  const records = {
    choices: [],
    personChoices: [
      { ...lunch, userId: 'u1', optionId: 'a' },
      { ...lunch, userId: 'u2', optionId: 'b' },
    ],
    away: [],
    batches: [],
  }

  it('cambia o borra solo la de esa persona y comida', () => {
    expect(applyPersonChoices(records, [{ ...lunch, userId: 'u2', optionId: 'c' }]).personChoices).toEqual([
      records.personChoices[0],
      { ...lunch, userId: 'u2', optionId: 'c' },
    ])
    expect(applyPersonChoices(records, [{ ...lunch, userId: 'u1', optionId: null }]).personChoices).toEqual([
      records.personChoices[1],
    ])
  })

  it('un guardado fallido recupera las de esa comida', () => {
    const emptied = { ...records, personChoices: [{ date: '2026-11-03', meal: 'lunch' as const, userId: 'u1', optionId: 'z' }] }
    expect(restoreMeal(emptied, records, lunch).personChoices).toEqual([...emptied.personChoices, ...records.personChoices])
  })
})

describe('loadPlanWeek', () => {
  it('resuelve la semana con una dieta', async () => {
    const result = await loadPlanWeek('h1', MONDAY)
    expect(mocks.fetchDiet).toHaveBeenCalledTimes(1)
    expect(result.data?.days).toHaveLength(7)
    expect(result.data?.days[0].meals[0].option?.id).toBe('o-a')
    expect(result.data?.people).toEqual([
      { userId: 'u1', name: 'Daniel', person: 1 },
      { userId: 'u2', name: 'Ana', person: 2 },
    ])
    expect(result.data?.dishes.get('d1')).toEqual({ id: 'd1', name: 'Curry', batchFriendly: true, fridgeDays: 3 })
  })
  it('carga las dos dietas el lunes de cambio y solo las relevantes', async () => {
    mocks.fetchDiets.mockResolvedValue(
      ok([summary('old', '2026-09-01'), summary('a', '2026-10-26'), summary('b', '2026-11-04')]),
    )
    const result = await loadPlanWeek('h1', MONDAY)
    expect(mocks.fetchDiet.mock.calls.map(([id]) => id)).toEqual(['a', 'b'])
    expect(result.data?.diets).toHaveLength(2)
  })
  it('sin dietas devuelve los días vacíos', async () => {
    mocks.fetchDiets.mockResolvedValue(ok([]))
    const result = await loadPlanWeek('h1', MONDAY)
    expect(result.data?.days.every((day) => day.meals.length === 0)).toBe(true)
  })
  it('descarta una dieta que ya no existe', async () => {
    mocks.fetchDiet.mockResolvedValue(ok(null))
    expect((await loadPlanWeek('h1', MONDAY)).data?.diets).toEqual([])
  })
  it.each(['fetchDiets', 'fetchPlanRecords', 'fetchMembers', 'fetchDishes', 'fetchDiet', 'fetchManualAway'] as const)(
    'falla si %s falla',
    async (name) => {
      mocks[name].mockResolvedValue(fail)
      const result = await loadPlanWeek('h1', MONDAY)
      expect(result.error?.message).toContain('No se han podido cargar')
    },
  )
})

describe('withRecords', () => {
  it('recalcula los días sin volver a la red', async () => {
    const week = (await loadPlanWeek('h1', MONDAY)).data!
    const next = withRecords(week, {
      personChoices: [], choices: [{ date: MONDAY, meal: 'lunch', optionId: 'o-a-2' }],
      away: [],
      batches: [],
    })
    expect(next.days[0].meals[0].option?.id).toBe('o-a-2')
    expect(week.days[0].meals[0].option?.id).toBe('o-a')
    expect(mocks.fetchDiet).toHaveBeenCalledTimes(1)
  })
})

describe('applyManualAway', () => {
  const entry = { date: MONDAY, meal: 'lunch' as const, userId: 'u1' }

  it('quita y repone lo marcado a mano; lo que cubre una regla sigue fuera', async () => {
    const loaded = (await loadPlanWeek('h1', MONDAY)).data!
    const week = { ...withRecords(loaded, { ...loaded.records, away: [entry] }), manualAway: [entry] }
    const removed = applyManualAway(week, [entry], false)
    expect(removed.manualAway).toEqual([])
    expect(removed.records.away).toEqual([])
    expect(applyManualAway(removed, [entry], true).records.away).toEqual([entry])

    const covered = { ...week, records: { ...week.records, ruleAway: [entry] } }
    expect(applyManualAway(covered, [entry], false).records.away).toEqual([entry])
  })
})

describe('applyChoiceChanges', () => {
  const records = {
    personChoices: [], choices: [
      { date: MONDAY, meal: 'lunch' as const, optionId: 'o-a-2' },
      { date: '2026-11-03', meal: 'lunch' as const, optionId: 'o-a-2' },
    ],
    away: [],
    batches: [
      {
        id: 'b1',
        dishId: 'd1',
        cookOn: MONDAY,
        meals: [
          { date: MONDAY, meal: 'lunch' as const },
          { date: '2026-11-03', meal: 'lunch' as const },
        ],
      },
      {
        id: 'b2',
        dishId: 'd1',
        cookOn: MONDAY,
        meals: [
          { date: '2026-11-04', meal: 'lunch' as const },
          { date: '2026-11-05', meal: 'lunch' as const },
          { date: '2026-11-06', meal: 'lunch' as const },
        ],
      },
    ],
  }

  it('sustituye la elección, borra la que vuelve a la primera y añade las nuevas', () => {
    const next = applyChoiceChanges(
      records,
      [
        { date: MONDAY, meal: 'lunch', optionId: null },
        { date: '2026-11-03', meal: 'lunch', optionId: 'o-a' },
        { date: '2026-11-04', meal: 'lunch', optionId: 'o-a-2' },
      ],
      [],
    )
    expect(next.choices).toEqual([
      { date: '2026-11-03', meal: 'lunch', optionId: 'o-a' },
      { date: '2026-11-04', meal: 'lunch', optionId: 'o-a-2' },
    ])
  })
  it('saca comidas de su tanda y borra las que se quedan con menos de dos', () => {
    const next = applyChoiceChanges(
      records,
      [],
      [
        { date: MONDAY, meal: 'lunch' },
        { date: '2026-11-04', meal: 'lunch' },
      ],
    )
    expect(next.batches.map((batch) => batch.id)).toEqual(['b2'])
    expect(next.batches[0].meals).toHaveLength(2)
  })
})

describe('applyAway', () => {
  const entry = { date: MONDAY, meal: 'lunch' as const, userId: 'u1' }
  const base = { personChoices: [], choices: [], away: [], batches: [] }

  it('añade y quita sin duplicar', () => {
    const marked = applyAway(applyAway(base, entry, true), entry, true)
    expect(marked.away).toEqual([entry])
    expect(applyAway(marked, entry, false).away).toEqual([])
  })
  it('no toca las ausencias de otra persona ni de otra comida', () => {
    const other = { ...entry, userId: 'u2' }
    const next = applyAway({ ...base, away: [other, { ...entry, meal: 'dinner' as const }] }, entry, true)
    expect(next.away).toHaveLength(3)
    expect(applyAway(next, entry, false).away).toHaveLength(2)
  })
})

describe('restoreMeal', () => {
  const lunch = (date: string) => ({ date, meal: 'lunch' as const })
  const batch = (id: string, dates: string[]) => ({ id, dishId: 'd1', cookOn: dates[0], meals: dates.map(lunch) })
  const target = lunch('2026-11-03')

  it('devuelve la elección de esa comida sin tocar las demás', () => {
    const previous: PlanRecords = { personChoices: [], choices: [{ ...target, optionId: 'o-a' }], away: [], batches: [] }
    const current: PlanRecords = {
      personChoices: [], choices: [
        { ...target, optionId: 'o-nuevo' },
        { ...lunch('2026-11-04'), optionId: 'o-otra' },
      ],
      away: [],
      batches: [],
    }
    expect(restoreMeal(current, previous, target).choices).toEqual([
      { ...lunch('2026-11-04'), optionId: 'o-otra' },
      { ...target, optionId: 'o-a' },
    ])
  })
  it('quita la elección si antes no había ninguna', () => {
    const previous: PlanRecords = { personChoices: [], choices: [], away: [], batches: [] }
    const current: PlanRecords = { personChoices: [], choices: [{ ...target, optionId: 'o-nuevo' }], away: [], batches: [] }
    expect(restoreMeal(current, previous, target).choices).toEqual([])
  })
  it('restaura las ausencias de esa comida y conserva las de otras', () => {
    const before = { ...target, userId: 'u1' }
    const meanwhile = { ...lunch('2026-11-05'), userId: 'u2' }
    const previous: PlanRecords = { personChoices: [], choices: [], away: [before], batches: [] }
    const current: PlanRecords = { personChoices: [], choices: [], away: [meanwhile], batches: [] }
    expect(restoreMeal(current, previous, target).away).toEqual([meanwhile, before])
  })
  it('devuelve la comida a su tanda', () => {
    const previous: PlanRecords = { personChoices: [], choices: [], away: [], batches: [batch('b1', ['2026-11-03', '2026-11-04', '2026-11-05'])] }
    const current: PlanRecords = { personChoices: [], choices: [], away: [], batches: [batch('b1', ['2026-11-04', '2026-11-05'])] }
    expect(restoreMeal(current, previous, target).batches[0].meals).toContainEqual(target)
  })
  it('reconstruye la tanda que el guardado deshizo', () => {
    const previous: PlanRecords = { personChoices: [], choices: [], away: [], batches: [batch('b1', ['2026-11-03', '2026-11-04'])] }
    const current: PlanRecords = { personChoices: [], choices: [], away: [], batches: [] }
    expect(restoreMeal(current, previous, target).batches).toEqual(previous.batches)
  })
  it('no duplica la comida si ya está en su tanda', () => {
    const records: PlanRecords = { personChoices: [], choices: [], away: [], batches: [batch('b1', ['2026-11-03', '2026-11-04'])] }
    expect(restoreMeal(records, records, target).batches).toEqual(records.batches)
  })
  it('no recupera comidas que otra tanda ha tomado mientras tanto', () => {
    const previous: PlanRecords = { personChoices: [], choices: [], away: [], batches: [batch('b1', ['2026-11-03', '2026-11-04'])] }
    const current: PlanRecords = { personChoices: [], choices: [], away: [], batches: [batch('b2', ['2026-11-04', '2026-11-05'])] }
    const restored = restoreMeal(current, previous, target).batches
    expect(restored.find((candidate) => candidate.id === 'b1')?.meals).toEqual([target])
    expect(restored.find((candidate) => candidate.id === 'b2')).toEqual(current.batches[0])
  })
})

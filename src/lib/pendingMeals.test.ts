import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetchDiets: vi.fn(),
  fetchDiet: vi.fn(),
  fetchPlanRecords: vi.fn(),
  fetchMealConfirmations: vi.fn(),
  fetchMembers: vi.fn(),
}))
vi.mock('@/lib/household', () => ({ fetchMembers: mocks.fetchMembers }))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  fetchDiets: mocks.fetchDiets,
  fetchDiet: mocks.fetchDiet,
}))
vi.mock('@/lib/plan', () => ({ fetchPlanRecords: mocks.fetchPlanRecords }))
vi.mock('@/lib/mealLogs', () => ({ fetchMealConfirmations: mocks.fetchMealConfirmations }))

import type { MenuEntry } from '@/lib/dayMenu'
import { DEFAULT_MEAL_TIMES, type MealTimes } from '@/lib/mealSchedule'
import { standardDiet } from '@/test/dayFixtures'
import {
  CONFIRM_MAX_DAYS_BACK,
  confirmFromTime,
  confirmStarted,
  fetchPendingMeals,
  isConfirmable,
  needsConfirmation,
  pendingMeals,
  pendingOf,
} from './pendingMeals'

const ok = <T,>(data: T) => ({ data, error: null })
const at = (iso: string) => new Date(`${iso}:00`)
const BOTH = ['u1', 'u2']
const logOf = (userId: string) => ({ userId, status: 'eaten' as const, awaySize: null, macros: null })
const confirmedBy = (date: string, meal: 'breakfast' | 'lunch', ...userIds: string[]) => ({
  date,
  meal,
  missing: [],
  logs: userIds.map(logOf),
})

describe('isConfirmable', () => {
  it('desde 30 min antes de la hora de la comida', () => {
    expect(isConfirmable('2026-11-03', 'lunch', at('2026-11-03T14:00'), DEFAULT_MEAL_TIMES)).toBe(true)
    expect(isConfirmable('2026-11-03', 'lunch', at('2026-11-03T13:59'), DEFAULT_MEAL_TIMES)).toBe(false)
  })
  it('los días anteriores siempre y los siguientes nunca', () => {
    expect(isConfirmable('2026-11-02', 'dinner', at('2026-11-03T07:00'), DEFAULT_MEAL_TIMES)).toBe(true)
    expect(isConfirmable('2026-11-04', 'breakfast', at('2026-11-03T23:00'), DEFAULT_MEAL_TIMES)).toBe(false)
  })
})

describe('plazo de confirmación', () => {
  it('solo se confirma hasta CONFIRM_MAX_DAYS_BACK días atrás', () => {
    const now = at('2026-11-13T12:00')
    expect(CONFIRM_MAX_DAYS_BACK).toBe(7)
    expect(isConfirmable('2026-11-06', 'dinner', now, DEFAULT_MEAL_TIMES)).toBe(true)
    expect(isConfirmable('2026-11-05', 'dinner', now, DEFAULT_MEAL_TIMES)).toBe(false)
  })
  it('confirmFromTime es la hora de la comida menos 30 min', () => {
    expect(confirmFromTime('lunch', '2026-11-13', DEFAULT_MEAL_TIMES)).toBe('14:00')
    expect(confirmFromTime('breakfast', '2026-11-13', DEFAULT_MEAL_TIMES)).toBe('07:30')
  })
})

describe('confirmStarted', () => {
  const now = at('2026-11-13T14:00')
  it('los días anteriores siempre, aunque ya no se puedan confirmar', () => {
    expect(confirmStarted('2026-11-12', 'dinner', now, DEFAULT_MEAL_TIMES)).toBe(true)
    expect(confirmStarted('2026-10-01', 'dinner', now, DEFAULT_MEAL_TIMES)).toBe(true)
  })
  it('hoy, desde 30 min antes de la hora de la comida; mañana, nunca', () => {
    expect(confirmStarted('2026-11-13', 'lunch', now, DEFAULT_MEAL_TIMES)).toBe(true)
    expect(confirmStarted('2026-11-13', 'lunch', at('2026-11-13T13:59'), DEFAULT_MEAL_TIMES)).toBe(false)
    expect(confirmStarted('2026-11-14', 'breakfast', now, DEFAULT_MEAL_TIMES)).toBe(false)
  })
})

describe('hora personal (regresión: se usaba siempre la de por defecto)', () => {
  const times: MealTimes = {
    workday: { ...DEFAULT_MEAL_TIMES.workday, lunch: '15:30' },
    weekend: { ...DEFAULT_MEAL_TIMES.weekend, dinner: '22:30' },
  }
  it('el almuerzo personal a las 15:30 no empieza a las 14:00', () => {
    expect(confirmStarted('2026-11-13', 'lunch', at('2026-11-13T14:00'), times)).toBe(false)
    expect(confirmStarted('2026-11-13', 'lunch', at('2026-11-13T15:00'), times)).toBe(true)
    expect(confirmFromTime('lunch', '2026-11-13', times)).toBe('15:00')
  })
  it('el fin de semana manda su horario', () => {
    expect(isConfirmable('2026-11-14', 'dinner', at('2026-11-14T21:00'), times)).toBe(false)
    expect(isConfirmable('2026-11-14', 'dinner', at('2026-11-14T22:00'), times)).toBe(true)
    expect(confirmFromTime('dinner', '2026-11-14', times)).toBe('22:00')
    expect(confirmFromTime('dinner', '2026-11-13', times)).toBe('21:00')
  })
})

describe('needsConfirmation', () => {
  const entry = (extra: Partial<MenuEntry>) => ({ option: {}, isFree: false, ...extra }) as MenuEntry
  it('no pide confirmar las libres ni las sin opción', () => {
    expect(needsConfirmation(entry({}))).toBe(true)
    expect(needsConfirmation(entry({ isFree: true }))).toBe(false)
    expect(needsConfirmation(entry({ option: null }))).toBe(false)
  })
})

describe('pendingMeals', () => {
  const menu = [
    { meal: 'breakfast', option: {}, isFree: false },
    { meal: 'lunch', option: {}, isFree: false },
    { meal: 'snack', option: null, isFree: true },
  ] as MenuEntry[]
  const day = [{ date: '2026-11-01', menu }]
  const house = { away: [], memberIds: BOTH }

  it('lista las que faltan, en orden, con quién falta, sin las libres', () => {
    const days = [...day, { date: '2026-11-02', menu }]
    const confirmed = [confirmedBy('2026-11-01', 'breakfast', 'u1', 'u2')]
    expect(pendingMeals(days, confirmed, house)).toEqual([
      { date: '2026-11-01', meal: 'lunch', userIds: BOTH },
      { date: '2026-11-02', meal: 'breakfast', userIds: BOTH },
      { date: '2026-11-02', meal: 'lunch', userIds: BOTH },
    ])
  })

  it('con una persona confirmada, la comida sigue pendiente solo para la otra', () => {
    const confirmed = [confirmedBy('2026-11-01', 'breakfast', 'u1'), confirmedBy('2026-11-01', 'lunch', 'u2')]
    expect(pendingMeals(day, confirmed, house)).toEqual([
      { date: '2026-11-01', meal: 'breakfast', userIds: ['u2'] },
      { date: '2026-11-01', meal: 'lunch', userIds: ['u1'] },
    ])
  })

  it('quien la hace fuera según el plan no la tiene pendiente; sin nadie pendiente, no sale', () => {
    const away = [
      { date: '2026-11-01', meal: 'breakfast' as const, userId: 'u1' },
      { date: '2026-11-01', meal: 'breakfast' as const, userId: 'u2' },
      { date: '2026-11-01', meal: 'lunch' as const, userId: 'u1' },
    ]
    expect(pendingMeals(day, [], { away, memberIds: BOTH })).toEqual([
      { date: '2026-11-01', meal: 'lunch', userIds: ['u2'] },
    ])
  })

  it('pendingOf: las de una persona o, con null, las de la casa', () => {
    const meals = pendingMeals(day, [confirmedBy('2026-11-01', 'breakfast', 'u1')], house)
    expect(pendingOf(meals, 'u1')).toEqual([{ date: '2026-11-01', meal: 'lunch', userIds: BOTH }])
    expect(pendingOf(meals, 'u2')).toHaveLength(2)
    expect(pendingOf(meals, null)).toHaveLength(2)
  })
})

describe('fetchPendingMeals', () => {
  const diet = standardDiet()
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchDiets.mockResolvedValue(ok([{ ...diet, slots: undefined }]))
    mocks.fetchDiet.mockResolvedValue(ok(diet))
    mocks.fetchPlanRecords.mockResolvedValue(ok({ choices: [], away: [], batches: [] }))
    mocks.fetchMealConfirmations.mockResolvedValue(ok([]))
    mocks.fetchMembers.mockResolvedValue(ok([{ userId: 'u1' }, { userId: 'u2' }]))
  })

  it('carga los tres días anteriores y los dos lunes que abarcan', async () => {
    const result = await fetchPendingMeals('h1', '2026-11-03')
    expect(mocks.fetchMealConfirmations).toHaveBeenCalledWith('h1', '2026-10-31', '2026-11-02')
    expect(mocks.fetchPlanRecords).toHaveBeenCalledTimes(2)
    // 4 comidas con opción por día x 3 días
    expect(result.data).toHaveLength(12)
  })

  it('quita las que han confirmado todos y deja a quien falta', async () => {
    mocks.fetchMealConfirmations.mockResolvedValue(
      ok([confirmedBy('2026-11-02', 'lunch', 'u1', 'u2'), confirmedBy('2026-11-02', 'breakfast', 'u1')]),
    )
    const result = await fetchPendingMeals('h1', '2026-11-03')
    expect(result.data).toHaveLength(11)
    expect(result.data).toContainEqual({ date: '2026-11-02', meal: 'breakfast', userIds: ['u2'] })
  })

  it('quita las que toda la casa hace fuera según el plan', async () => {
    const away = ['u1', 'u2'].map((userId) => ({ date: '2026-11-02', meal: 'lunch', userId }))
    mocks.fetchPlanRecords.mockImplementation((_: string, monday: string) =>
      Promise.resolve(ok({ choices: [], away: monday === '2026-11-02' ? away : [], batches: [] })),
    )
    const result = await fetchPendingMeals('h1', '2026-11-03')
    expect(result.data).toHaveLength(11)
    expect(result.data?.some((item) => item.date === '2026-11-02' && item.meal === 'lunch')).toBe(false)
  })

  it('si no cargan las personas de la casa, devuelve error', async () => {
    mocks.fetchMembers.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await fetchPendingMeals('h1', '2026-11-03')).error).not.toBeNull()
  })

  it('si algo falla devuelve error', async () => {
    mocks.fetchMealConfirmations.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await fetchPendingMeals('h1', '2026-11-03')).error).not.toBeNull()
    mocks.fetchMealConfirmations.mockResolvedValue(ok([]))
    mocks.fetchDiet.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await fetchPendingMeals('h1', '2026-11-03')).error).not.toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { MEAL_ORDER, type MealType } from './dietLabels'
import { awayRuns, entriesOn, remainingDates, runOn } from './planAway'

const entries = (date: string, meals: MealType[] = [...MEAL_ORDER], userId = 'u1') =>
  meals.map((meal) => ({ date, meal, userId }))
const three = () => ['breakfast', 'lunch', 'dinner'] as MealType[]

describe('awayRuns', () => {
  it('une los días seguidos de cada persona', () => {
    const manual = [...entries('2026-11-02'), ...entries('2026-11-03'), ...entries('2026-11-05'), ...entries('2026-11-02', undefined, 'u2')]
    expect(awayRuns(manual, three)).toEqual([
      { userId: 'u1', from: '2026-11-02', to: '2026-11-03' },
      { userId: 'u2', from: '2026-11-02', to: '2026-11-02' },
      { userId: 'u1', from: '2026-11-05', to: '2026-11-05' },
    ])
  })
  it('un día suelto solo cuenta entero; una comida suelta, nunca', () => {
    expect(awayRuns(entries('2026-11-02', ['lunch']), three)).toEqual([])
    expect(awayRuns(entries('2026-11-02', ['lunch', 'dinner']), three)).toEqual([])
    expect(awayRuns(entries('2026-11-02', three()), three)).toHaveLength(1)
    expect(awayRuns([...entries('2026-11-02', ['lunch']), ...entries('2026-11-03', ['dinner'])], three)).toEqual([])
  })
  it('dentro de un tramo, un día al que le falta una comida sigue contando', () => {
    const manual = [...entries('2026-11-02', ['breakfast', 'lunch']), ...entries('2026-11-03')]
    expect(awayRuns(manual, three)).toEqual([{ userId: 'u1', from: '2026-11-02', to: '2026-11-03' }])
  })
})

describe('días y filas de un tramo', () => {
  const run = { userId: 'u1', from: '2026-11-02', to: '2026-11-04' }
  it('solo quedan los de hoy en adelante', () => {
    expect(remainingDates(run, '2026-11-03')).toEqual(['2026-11-03', '2026-11-04'])
    expect(remainingDates(run, '2026-11-05')).toEqual([])
  })
  it('encuentra el tramo de un día y sus filas', () => {
    expect(runOn([run], 'u1', '2026-11-03')).toBe(run)
    expect(runOn([run], 'u2', '2026-11-03')).toBeUndefined()
    const manual = [...entries('2026-11-02', ['lunch']), ...entries('2026-11-03', ['lunch'], 'u2')]
    expect(entriesOn(manual, 'u1', ['2026-11-02', '2026-11-03'])).toEqual([manual[0]])
  })
})

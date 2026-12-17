import { describe, expect, it } from 'vitest'
import {
  effectiveAway,
  removalFor,
  ruleAddedText,
  ruleCovers,
  ruleInputError,
  ruleSummary,
  weekdaysText,
  type AwayRule,
} from './planAwayRules'

// 2026-11-30 es lunes.
const rule = (extra: Partial<AwayRule> = {}): AwayRule => ({
  id: 'r1',
  userId: 'u1',
  meal: 'breakfast',
  weekdays: [1, 3],
  startsOn: '2026-11-30',
  endsOn: null,
  ...extra,
})
const entry = (date: string, userId = 'u1') => ({ date, meal: 'breakfast' as const, userId })

describe('ruleCovers', () => {
  it('cubre los días de la semana de la regla desde que empieza', () => {
    expect(ruleCovers(rule(), '2026-11-30', 'breakfast')).toBe(true)
    expect(ruleCovers(rule(), '2026-12-02', 'breakfast')).toBe(true)
  })
  it.each([
    ['otro día de la semana', '2026-12-01', 'breakfast'],
    ['antes de empezar', '2026-11-25', 'breakfast'],
    ['otra comida', '2026-11-30', 'lunch'],
  ] as const)('no cubre %s', (_name, date, meal) => {
    expect(ruleCovers(rule(), date, meal)).toBe(false)
  })
  it('«hasta» está incluido y después ya no cubre', () => {
    const ending = rule({ endsOn: '2026-12-07' })
    expect(ruleCovers(ending, '2026-12-07', 'breakfast')).toBe(true)
    expect(ruleCovers(ending, '2026-12-09', 'breakfast')).toBe(false)
  })
})

describe('effectiveAway', () => {
  const week = ['2026-11-30', '2026-12-01', '2026-12-02']

  it('añade los días de la regla a lo marcado a mano, sin duplicar', () => {
    const result = effectiveAway([entry('2026-11-30'), entry('2026-12-01')], [rule()], [], week)
    expect(result).toHaveLength(3)
    expect(result).toEqual(expect.arrayContaining(week.map((date) => entry(date))))
  })
  it('una anulación quita ese día de la regla', () => {
    expect(effectiveAway([], [rule()], [entry('2026-11-30')], week)).toEqual([entry('2026-12-02')])
  })
  it('la anulación no quita lo marcado a mano', () => {
    expect(effectiveAway([entry('2026-12-01')], [], [entry('2026-12-01')], week)).toEqual([entry('2026-12-01')])
  })
  it('una anulación vale para todas las reglas solapadas', () => {
    const rules = [rule(), rule({ id: 'r2', weekdays: [1] })]
    expect(effectiveAway([], rules, [entry('2026-11-30')], ['2026-11-30'])).toEqual([])
  })
  it('la anulación de una persona no toca a la otra', () => {
    const rules = [rule(), rule({ id: 'r2', userId: 'u2' })]
    expect(effectiveAway([], rules, [entry('2026-11-30')], ['2026-11-30'])).toEqual([entry('2026-11-30', 'u2')])
  })
  it('no devuelve fechas fuera de las pedidas', () => {
    expect(effectiveAway([entry('2026-12-20')], [rule()], [], ['2026-12-01'])).toEqual([])
  })
})

describe('weekdaysText', () => {
  it.each([
    [[1, 3], 'Lunes y miércoles'],
    [[1, 2, 5], 'Lunes, martes y viernes'],
    [[1, 2, 3, 4, 5], 'De lunes a viernes'],
    [[1, 2, 3, 4, 5, 6, 7], 'Todos los días'],
    [[5], 'Viernes'],
  ] as const)('%j → %s', (days, text) => {
    expect(weekdaysText([...days])).toBe(text)
  })
})

describe('ruleSummary', () => {
  it('dice comida, días y desde cuándo', () => {
    expect(ruleSummary(rule())).toBe('Desayuno · lunes y miércoles · desde el lunes 30 nov')
  })
  it('añade hasta cuándo si tiene fin', () => {
    expect(ruleSummary(rule({ endsOn: '2026-12-18' }))).toBe(
      'Desayuno · lunes y miércoles · desde el lunes 30 nov · hasta el viernes 18 dic',
    )
  })
})

describe('ruleAddedText', () => {
  it.each([
    ['breakfast', [1, 3], 'Dani hará el desayuno fuera los lunes y miércoles.'],
    ['dinner', [6, 7], 'Dani hará la cena fuera los sábados y domingos.'],
    ['lunch', [1, 2, 3, 4, 5], 'Dani hará el almuerzo fuera de lunes a viernes.'],
    ['snack', [1, 2, 3, 4, 5, 6, 7], 'Dani hará la merienda fuera todos los días.'],
    ['mid_morning', [2], 'Dani hará la media mañana fuera los martes.'],
  ] as const)('%s %j', (meal, days, text) => {
    expect(ruleAddedText('Dani', meal, [...days])).toBe(text)
  })
})

describe('removalFor', () => {
  it.each(['2026-12-01', '2026-11-30'])('se borra si empieza hoy o después (%s)', (startsOn) => {
    expect(removalFor(rule({ startsOn }), '2026-11-30')).toEqual({ kind: 'delete' })
  })
  it('se termina ayer si ya empezó', () => {
    expect(removalFor(rule({ startsOn: '2026-11-20' }), '2026-12-01')).toEqual({ kind: 'end', endsOn: '2026-11-30' })
  })
})

describe('ruleInputError', () => {
  const today = '2026-11-30'
  const input = { userId: 'u1', meal: 'breakfast' as const, weekdays: [1 as const], startsOn: today, endsOn: null }

  it('vale una regla completa', () => {
    expect(ruleInputError(input, today)).toBeNull()
    expect(ruleInputError({ ...input, endsOn: today }, today)).toBeNull()
  })
  it('pide al menos un día', () => {
    expect(ruleInputError({ ...input, weekdays: [] }, today)).toBe('Elige al menos un día.')
  })
  it.each(['', '2026-11-29'])('pide un «Desde» de hoy en adelante (%j)', (startsOn) => {
    expect(ruleInputError({ ...input, startsOn }, today)).toBe('Elige un «Desde» de hoy en adelante.')
  })
  it('«Hasta» no puede ser antes', () => {
    expect(ruleInputError({ ...input, startsOn: '2026-12-05', endsOn: '2026-12-04' }, today)).toBe(
      '«Hasta» no puede ser antes de «Desde».',
    )
  })
})

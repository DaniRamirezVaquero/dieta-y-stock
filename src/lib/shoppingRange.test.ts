import { describe, expect, it } from 'vitest'
import { makeDiet } from '@/test/dayFixtures'
import type { RotationWeek } from './dietLabels'
import type { DietSummary } from './diets'
import { dietListEnd, listRange, rotationWeekAt } from './shoppingRange'

// Lunes 2026-11-02 = semana 1 de una dieta que empieza el lunes 2026-11-02.
const diet = (rotationWeeks: RotationWeek, startsOn = '2026-11-02', extra: Partial<DietSummary> = {}): DietSummary => ({
  ...makeDiet(`d-${startsOn}`, startsOn, []),
  rotationWeeks,
  ...extra,
})

describe('dietListEnd', () => {
  it('R=2 en la semana 1: el domingo de la semana siguiente', () => {
    expect(dietListEnd([diet(2)], '2026-11-02', '2026-11-04')).toBe('2026-11-15')
  })

  it('R=2 en la semana 2: el domingo de esta semana (los dos alcances coinciden)', () => {
    expect(dietListEnd([diet(2)], '2026-11-09', '2026-11-10')).toBe('2026-11-15')
    expect(listRange([diet(2)], '2026-11-09', '2026-11-10', 'diet').canSpan).toBe(false)
  })

  it('una dieta de 1 semana acaba esta semana', () => {
    expect(dietListEnd([diet(1)], '2026-11-02', '2026-11-02')).toBe('2026-11-08')
  })

  it('no pasa de la víspera de la siguiente dieta, pero sí cubre la semana entera', () => {
    expect(dietListEnd([diet(3), diet(1, '2026-11-11')], '2026-11-02', '2026-11-03')).toBe('2026-11-10')
    // La siguiente empieza en esta misma semana: la semana de la lista se ve entera.
    expect(dietListEnd([diet(3), diet(1, '2026-11-05')], '2026-11-02', '2026-11-03')).toBe('2026-11-08')
  })

  it('un cambio de semana que pone la 2 este lunes cierra la vuelta esta semana', () => {
    const shifted = diet(2, '2026-11-02', { weekShifts: [{ fromMonday: '2026-11-02', week: 2 }] })
    expect(dietListEnd([shifted], '2026-11-02', '2026-11-03')).toBe('2026-11-08')
  })

  it('sin dieta vigente, la propia semana', () => {
    expect(dietListEnd([diet(2, '2026-12-07')], '2026-11-02', '2026-11-03')).toBe('2026-11-08')
    expect(dietListEnd([], '2026-11-02', '2026-11-03')).toBe('2026-11-08')
  })

  it('una lista de la semana siguiente parte de la semana de rotación de ese lunes', () => {
    expect(dietListEnd([diet(2)], '2026-11-09', '2026-11-04')).toBe('2026-11-15')
    // R=3: la lista del lunes 9 (semana 2) llega al domingo 16.
    expect(dietListEnd([diet(3)], '2026-11-09', '2026-11-04')).toBe('2026-11-22')
  })
})

describe('listRange', () => {
  it('«diet» un jueves con R=2: de jueves al domingo siguiente y dos semanas de compra', () => {
    const range = listRange([diet(2)], '2026-11-02', '2026-11-05', 'diet')
    expect(range.dates[0]).toBe('2026-11-05')
    expect(range.dates.at(-1)).toBe('2026-11-15')
    expect(range.dates).toHaveLength(11)
    expect(range.mondays).toEqual(['2026-11-02', '2026-11-09'])
    expect(range.canSpan).toBe(true)
  })

  it('«week» cubre solo esta semana aunque la dieta siga', () => {
    const range = listRange([diet(2)], '2026-11-02', '2026-11-05', 'week')
    expect(range.dates).toEqual(['2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'])
    expect(range.mondays).toEqual(['2026-11-02'])
    expect(range.canSpan).toBe(true)
  })

  it('una semana pasada no tiene días ni alcance «hasta el final», aunque la dieta siga', () => {
    const range = listRange([diet(3)], '2026-11-02', '2026-11-20', 'diet')
    expect(range.dates).toEqual([])
    expect(range.mondays).toEqual(['2026-11-02'])
    expect(range.canSpan).toBe(false)
  })

  it('una semana futura va entera y una pasada no tiene días', () => {
    expect(listRange([diet(1)], '2026-11-09', '2026-11-04', 'week').dates).toHaveLength(7)
    expect(listRange([diet(1)], '2026-11-02', '2026-11-09', 'week').dates).toEqual([])
  })
})

describe('rotationWeekAt', () => {
  it('da la semana de rotación de ese lunes y null sin dieta', () => {
    expect(rotationWeekAt([diet(2)], '2026-11-09')).toBe(2)
    expect(rotationWeekAt([diet(2)], '2026-11-16')).toBe(1)
    expect(rotationWeekAt([], '2026-11-09')).toBeNull()
  })
})

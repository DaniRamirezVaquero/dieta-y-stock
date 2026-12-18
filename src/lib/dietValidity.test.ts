import { describe, expect, it, vi } from 'vitest'
import type { DietSummary } from './diets'
import { daysWithoutDiet, movedRange, startDateError } from './dietValidity'

vi.mock('./supabase', () => ({ supabase: {} }))

const diet = (id: string, startsOn: string): DietSummary => ({ id, name: id, startsOn, firstMeal: 'breakfast', rotationWeeks: 1, weekShifts: [] })
const A = diet('a', '2026-11-02')
const B = diet('b', '2026-11-16')

describe('startDateError', () => {
  it('rechaza vacía y la fecha de otra dieta, no la propia', () => {
    expect(startDateError('', 'b', [A, B])).toMatch(/fecha/)
    expect(startDateError('2026-11-02', 'b', [A, B])).toMatch(/otra dieta/)
    expect(startDateError('2026-11-16', 'b', [A, B])).toBeNull()
    expect(startDateError('2026-11-20', 'b', [A, B])).toBeNull()
  })
})

describe('daysWithoutDiet', () => {
  it('solo si es la primera dieta y se retrasa', () => {
    expect(daysWithoutDiet(A, '2026-11-05', [A, B])).toEqual({ from: '2026-11-02', to: '2026-11-04' })
    expect(daysWithoutDiet(A, '2026-10-30', [A, B])).toBeNull()
    expect(daysWithoutDiet(B, '2026-11-20', [A, B])).toBeNull()
  })
})

describe('movedRange', () => {
  it('da el tramo que cambia de dieta, en cualquier sentido', () => {
    expect(movedRange('2026-11-16', '2026-11-18')).toEqual({ from: '2026-11-16', to: '2026-11-18' })
    expect(movedRange('2026-11-16', '2026-11-12')).toEqual({ from: '2026-11-12', to: '2026-11-16' })
    expect(movedRange('2026-11-16', '2026-11-16')).toBeNull()
  })
})

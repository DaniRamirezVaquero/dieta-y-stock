import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { markCompensationShown, saveCompensation } from '@/lib/compensationData'
import { buildDayView } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { DAY, dayData } from '@/test/dayData'
import { useCompensation } from './useCompensation'
import type { DayState } from './useDayPortions'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/compensationData', () => ({
  saveCompensation: vi.fn(async () => ({ data: null, error: null })),
  markCompensationShown: vi.fn(async () => ({ data: null, error: null })),
}))
vi.mock('./useAppNow', () => {
  const now = new Date('2026-11-03T08:00:00')
  return { useAppNow: () => now }
})

const breakfast: MealConfirmation = {
  date: DAY,
  meal: 'breakfast',
  missing: [],
  logs: [{ userId: 'u1', status: 'free', awaySize: null, macros: { kcal: 1600, protein: 90, carbs: 0, fat: 0 } }],
}
const reload = vi.fn()
const day: DayState = { status: 'ready', reload, ...buildDayView(dayData({ confirmations: [breakfast] }), DAY) }

beforeEach(() => vi.clearAllMocks())

describe('useCompensation', () => {
  it('apunta que el aviso se ha visto y guarda la respuesta', async () => {
    const { result } = renderHook(() => useCompensation(day, 'h', 'u1', DAY))
    await waitFor(() => expect(markCompensationShown).toHaveBeenCalledWith('h', 'u1', DAY))
    await act(() => result.current!.accept())
    expect(saveCompensation).toHaveBeenLastCalledWith('h', 'u1', DAY, { choice: 'accepted', compensation: result.current!.offer })
    await act(() => result.current!.reject())
    expect(saveCompensation).toHaveBeenLastCalledWith('h', 'u1', DAY, { choice: 'rejected' })
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('deshace por comida o entero', async () => {
    const offer = renderHook(() => useCompensation(day, 'h', 'u1', DAY)).result.current!.offer!
    const record = { userId: 'u1', date: DAY, shownAt: 'x', choice: 'accepted' as const, compensation: offer }
    const applied: DayState = { ...day, records: [record] }
    const { result } = renderHook(() => useCompensation(applied, 'h', 'u1', DAY))
    await act(() => result.current!.undoMeal('dinner'))
    expect(vi.mocked(saveCompensation).mock.lastCall![3].compensation!.meals.map((meal) => meal.meal)).not.toContain('dinner')
    await act(() => result.current!.undoAll())
    expect(saveCompensation).toHaveBeenLastCalledWith('h', 'u1', DAY, { compensation: null, choice: null })
  })

  it('sin día cargado no hay nada', () => {
    expect(renderHook(() => useCompensation({ status: 'loading' }, 'h', 'u1', DAY)).result.current).toBeNull()
  })
})

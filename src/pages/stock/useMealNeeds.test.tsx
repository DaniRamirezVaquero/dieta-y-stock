import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { MealNeed } from '@/lib/mealNeeds'
import { markNeedsSynced } from '@/lib/scheduleSignal'
import { useMealNeeds } from './useMealNeeds'

const mocks = vi.hoisted(() => ({ fetchMealNeeds: vi.fn(), withOptionNames: vi.fn() }))
vi.mock('@/lib/mealNeedsSync', () => ({ fetchMealNeeds: mocks.fetchMealNeeds, withOptionNames: mocks.withOptionNames }))

const NEED: MealNeed = { date: '2026-11-05', meal: 'lunch', foodIds: ['f-pollo'], dishIds: [], dinerIds: ['u1'], foodGrams: { 'f-pollo': 300 } }

describe('useMealNeeds', () => {
  it('si la sincronización termina con la pantalla abierta, pone el nombre de la opción sin volver a consultar', async () => {
    mocks.fetchMealNeeds.mockResolvedValue({ data: [NEED], error: null })
    // Aún sin sincronizar en la sesión: lo leído viene sin nombre.
    mocks.withOptionNames.mockImplementation((_householdId: string, needs: MealNeed[]) => needs)
    const { result } = renderHook(() => useMealNeeds('h1', '2026-11-03'))
    await waitFor(() => expect(result.current).toEqual([NEED]))

    mocks.withOptionNames.mockImplementation((_householdId: string, needs: MealNeed[]) =>
      needs.map((need) => ({ ...need, optionName: 'Pollo a la plancha' })),
    )
    act(() => markNeedsSynced())

    expect(result.current?.[0].optionName).toBe('Pollo a la plancha')
    expect(mocks.fetchMealNeeds).toHaveBeenCalledTimes(1)
  })
})

import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: { status: 'signedIn', membership: { householdId: 'h1' } } as unknown,
  fetchFoods: vi.fn(),
}))
vi.mock('@/lib/foods', () => ({ fetchFoods: mocks.fetchFoods }))

import { AuthContext, type AuthContextValue } from '@/auth/authContext'
import { useHouseholdFoods } from './useHouseholdFoods'

const wrapper = ({ children }: { children: ReactNode }) => (
  <AuthContext.Provider value={mocks.auth as AuthContextValue}>{children}</AuthContext.Provider>
)

beforeEach(() => mocks.fetchFoods.mockReset())

describe('useHouseholdFoods', () => {
  it('carga id y nombre de los alimentos de la casa', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: [{ id: 'a', name: 'Huevos', kcal: 1 }], error: null })
    const { result } = renderHook(() => useHouseholdFoods(), { wrapper })
    await waitFor(() => expect(result.current).toEqual([{ id: 'a', name: 'Huevos' }]))
    expect(mocks.fetchFoods).toHaveBeenCalledWith('h1')
  })

  it('devuelve lista vacía si falla', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: null, error: { message: 'x' } })
    const { result } = renderHook(() => useHouseholdFoods(), { wrapper })
    await waitFor(() => expect(mocks.fetchFoods).toHaveBeenCalled())
    expect(result.current).toEqual([])
  })

  it('sin proveedor de sesión no carga nada', () => {
    const { result } = renderHook(() => useHouseholdFoods())
    expect(result.current).toEqual([])
    expect(mocks.fetchFoods).not.toHaveBeenCalled()
  })
})

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearConfirmed, markConfirmed, peekConfirmed } from './justConfirmed'
import { useCelebration } from './useCelebration'

const DATE = '2026-12-25'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  clearConfirmed()
  vi.useRealTimers()
})

const setup = (ready = true) => renderHook(({ ready }) => useCelebration(DATE, ready), { initialProps: { ready } })

describe('useCelebration', () => {
  it('sin nada recién confirmado no hay gesto', () => {
    expect(setup().result.current.celebration).toBeNull()
  })

  it('espera a que el día esté cargado y pasa por tapa, plegado y barras', () => {
    markConfirmed({ date: DATE, meal: 'lunch', userIds: ['a'] })
    const { result, rerender } = setup(false)
    expect(result.current.celebration).toBeNull()

    rerender({ ready: true })
    expect(result.current.celebration?.phase).toBe('cover')
    act(() => void vi.advanceTimersByTime(240))
    expect(result.current.celebration?.phase).toBe('fold')
    act(() => void vi.advanceTimersByTime(140))
    expect(result.current.celebration?.phase).toBe('bars')
    act(() => void vi.advanceTimersByTime(280))
    expect(result.current.celebration).toBeNull()
    expect(peekConfirmed(DATE)).toBeNull()
  })

  it('tocar la tarjeta lo corta', () => {
    markConfirmed({ date: DATE, meal: 'lunch', userIds: ['a'] })
    const { result } = setup()

    act(() => result.current.finish())

    expect(result.current.celebration).toBeNull()
  })

  it('un recado viejo o de otro día no cuenta', () => {
    markConfirmed({ date: '2026-12-24', meal: 'lunch', userIds: ['a'] })
    expect(setup().result.current.celebration).toBeNull()

    markConfirmed({ date: DATE, meal: 'lunch', userIds: ['a'] })
    vi.advanceTimersByTime(20_000)
    expect(peekConfirmed(DATE)).toBeNull()
  })
})

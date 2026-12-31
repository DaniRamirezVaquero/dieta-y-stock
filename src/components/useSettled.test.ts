import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SETTLE_CAP_MS, useSettled } from './useSettled'

const run = () =>
  renderHook(({ key, started, ready }) => useSettled(key, started, ready), {
    initialProps: { key: 'a', started: false, ready: false },
  })

describe('useSettled', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('espera a lo secundario y ya no vuelve atrás con las recargas', () => {
    const view = run()
    view.rerender({ key: 'a', started: true, ready: false })
    expect(view.result.current).toBe(false)
    view.rerender({ key: 'a', started: true, ready: true })
    expect(view.result.current).toBe(true)
    view.rerender({ key: 'a', started: true, ready: false })
    expect(view.result.current).toBe(true)
  })

  it('no espera más del tope, contado desde que está lo principal', () => {
    const view = run()
    act(() => vi.advanceTimersByTime(SETTLE_CAP_MS))
    view.rerender({ key: 'a', started: true, ready: false })
    expect(view.result.current).toBe(false)
    act(() => vi.advanceTimersByTime(SETTLE_CAP_MS))
    expect(view.result.current).toBe(true)
  })

  it('otra clave vuelve a esperar', () => {
    const view = run()
    view.rerender({ key: 'a', started: true, ready: true })
    view.rerender({ key: 'b', started: true, ready: false })
    expect(view.result.current).toBe(false)
  })
})

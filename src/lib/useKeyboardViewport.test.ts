import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useKeyboardViewport } from './useKeyboardViewport'

function fakeViewport(height: number) {
  const target = Object.assign(new EventTarget(), { height, offsetTop: 0 })
  vi.stubGlobal('innerHeight', 800)
  vi.stubGlobal('visualViewport', target)
  return target
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useKeyboardViewport', () => {
  it('sigue lo que tapa el teclado y vuelve a null al cerrarse', () => {
    const visual = fakeViewport(800)
    const { result } = renderHook(() => useKeyboardViewport(true))
    expect(result.current).toBeNull()

    act(() => {
      visual.height = 500
      visual.dispatchEvent(new Event('resize'))
    })
    expect(result.current).toEqual({ bottom: 300, height: 500 })

    act(() => {
      visual.height = 800
      visual.dispatchEvent(new Event('scroll'))
    })
    expect(result.current).toBeNull()
  })

  it('ampliar con los dedos no se toma por el teclado', () => {
    const visual = Object.assign(fakeViewport(800), { scale: 1 })
    const { result } = renderHook(() => useKeyboardViewport(true))
    act(() => {
      Object.assign(visual, { height: 400, scale: 2 })
      visual.dispatchEvent(new Event('resize'))
    })
    expect(result.current).toBeNull()
  })

  it('desactivado o sin visualViewport no dice nada', () => {
    fakeViewport(500)
    expect(renderHook(() => useKeyboardViewport(false)).result.current).toBeNull()
    vi.stubGlobal('visualViewport', null)
    expect(renderHook(() => useKeyboardViewport(true)).result.current).toBeNull()
  })
})

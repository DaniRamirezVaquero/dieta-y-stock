import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SplashGate } from './SplashGate'

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }))
vi.mock('@/auth/useAuth', () => ({ useAuth }))

const isExiting = () => document.getElementById('splash')!.classList.contains('s-exit')

describe('SplashGate', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(performance, 'now').mockReturnValue(10_000)
    document.body.insertAdjacentHTML('afterbegin', '<div id="splash"></div><div id="root"></div>')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.getElementById('splash')?.remove()
    document.getElementById('root')?.remove()
  })

  it('mantiene la pantalla de carga mientras la sesión carga', () => {
    useAuth.mockReturnValue({ status: 'loading' })
    render(<SplashGate />)

    expect(isExiting()).toBe(false)
  })

  it.each(['signedOut', 'signedIn', 'membershipError'])('la retira con la sesión resuelta (%s)', (status) => {
    useAuth.mockReturnValue({ status })
    render(<SplashGate />)
    expect(isExiting()).toBe(false)

    vi.advanceTimersByTime(151)
    expect(isExiting()).toBe(true)
  })

  it('la retira a los 10 s aunque la sesión siga cargando', () => {
    useAuth.mockReturnValue({ status: 'loading' })
    render(<SplashGate />)

    vi.advanceTimersByTime(10_000)
    expect(isExiting()).toBe(true)
  })
})

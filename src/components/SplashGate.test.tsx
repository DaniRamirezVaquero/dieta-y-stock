import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SplashGate } from './SplashGate'

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }))
vi.mock('@/auth/useAuth', () => ({ useAuth }))

const isExiting = () => document.getElementById('splash')!.classList.contains('s-exit')

describe('SplashGate', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    document.body.insertAdjacentHTML('afterbegin', '<div id="splash"></div>')
  })
  afterEach(() => {
    vi.useRealTimers()
    document.getElementById('splash')?.remove()
  })

  it('mantiene la pantalla de carga mientras la sesión carga', () => {
    useAuth.mockReturnValue({ status: 'loading' })
    render(<SplashGate />)

    expect(isExiting()).toBe(false)
  })

  it.each(['signedOut', 'signedIn', 'membershipError'])('la retira con la sesión resuelta (%s)', (status) => {
    useAuth.mockReturnValue({ status })
    render(<SplashGate />)

    expect(isExiting()).toBe(true)
  })

  it('la retira a los 10 s aunque la sesión siga cargando', () => {
    useAuth.mockReturnValue({ status: 'loading' })
    render(<SplashGate />)

    vi.advanceTimersByTime(10_000)
    expect(isExiting()).toBe(true)
  })
})

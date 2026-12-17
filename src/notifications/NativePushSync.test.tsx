import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SYNC_MIN_INTERVAL_MS } from '@/notifications/MealNeedsSync'
import { NativePushSync } from './NativePushSync'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn() }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const signedIn = { status: 'signedIn', membership: { householdId: 'h1' }, session: { user: { id: 'u1' } } }
const flush = () =>
  act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('NativePushSync', () => {
  const refresh = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    refresh.mockReset()
    refresh.mockResolvedValue(undefined)
    mocks.useAuth.mockReturnValue(signedIn)
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('en el APK comprueba el token al abrir', async () => {
    render(<NativePushSync isNative={() => true} refresh={refresh} />)
    await flush()
    expect(refresh).toHaveBeenCalledWith('h1')
  })

  it('en la web no hace nada', async () => {
    render(<NativePushSync isNative={() => false} refresh={refresh} />)
    await flush()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('sin sesión no hace nada', async () => {
    mocks.useAuth.mockReturnValue({ status: 'signedOut' })
    render(<NativePushSync isNative={() => true} refresh={refresh} />)
    await flush()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('A7: si cambia la casa, vuelve a comprobar el token con la nueva', async () => {
    const { rerender } = render(<NativePushSync isNative={() => true} refresh={refresh} />)
    await flush()
    expect(refresh).toHaveBeenLastCalledWith('h1')
    mocks.useAuth.mockReturnValue({ ...signedIn, membership: { householdId: 'h2' } })
    rerender(<NativePushSync isNative={() => true} refresh={refresh} />)
    await flush()
    expect(refresh).toHaveBeenCalledTimes(2)
    expect(refresh).toHaveBeenLastCalledWith('h2')
  })

  it('A7: al desmontar deja de escuchar al volver a la app', async () => {
    const { unmount } = render(<NativePushSync isNative={() => true} refresh={refresh} />)
    await flush()
    unmount()
    vi.setSystemTime(Date.now() + SYNC_MIN_INTERVAL_MS + 1)
    setVisibility('visible')
    await flush()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('al volver a la app repite solo pasados 10 minutos', async () => {
    render(<NativePushSync isNative={() => true} refresh={refresh} />)
    await flush()
    setVisibility('visible')
    await flush()
    expect(refresh).toHaveBeenCalledTimes(1)
    vi.setSystemTime(Date.now() + SYNC_MIN_INTERVAL_MS + 1)
    setVisibility('hidden')
    await flush()
    expect(refresh).toHaveBeenCalledTimes(1)
    setVisibility('visible')
    await flush()
    expect(refresh).toHaveBeenCalledTimes(2)
  })
})

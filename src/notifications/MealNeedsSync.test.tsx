import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { MealNeedsSync, SYNC_DEBOUNCE_MS, SYNC_MIN_INTERVAL_MS } from './MealNeedsSync'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn() }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const signedIn = { status: 'signedIn', membership: { householdId: 'h1' } }
const flush = () => act(async () => { await Promise.resolve() })

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('MealNeedsSync', () => {
  const sync = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    sync.mockReset()
    sync.mockResolvedValue({ data: null, error: null })
    mocks.useAuth.mockReturnValue(signedIn)
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('sincroniza una vez al montar con el hogar y la fecha de hoy', async () => {
    render(<MealNeedsSync sync={sync} />)
    await flush()
    expect(sync).toHaveBeenCalledTimes(1)
    expect(sync).toHaveBeenCalledWith('h1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/))
  })

  it('con la pantalla de carga puesta espera a que se retire', async () => {
    const splash = document.createElement('div')
    splash.id = 'splash'
    document.body.append(splash)
    render(<MealNeedsSync sync={sync} />)
    await flush()
    expect(sync).not.toHaveBeenCalled()

    act(() => void document.dispatchEvent(new Event('splash:uncovered')))
    await flush()
    expect(sync).toHaveBeenCalledTimes(1)
    splash.remove()
  })

  it('no hace nada sin hogar', async () => {
    mocks.useAuth.mockReturnValue({ status: 'signedOut' })
    render(<MealNeedsSync sync={sync} />)
    await flush()
    expect(sync).not.toHaveBeenCalled()
  })

  it('un cambio del plan sincroniza otra vez tras la espera, y varios seguidos cuentan una vez', async () => {
    render(<MealNeedsSync sync={sync} />)
    await flush()
    act(() => {
      markPlanChanged()
      markPlanChanged()
    })
    await act(async () => {
      vi.advanceTimersByTime(SYNC_DEBOUNCE_MS - 1)
    })
    expect(sync).toHaveBeenCalledTimes(1)
    await act(async () => {
      vi.advanceTimersByTime(1)
    })
    expect(sync).toHaveBeenCalledTimes(2)
  })

  it('al volver a la app solo resincroniza si han pasado los minutos mínimos', async () => {
    render(<MealNeedsSync sync={sync} />)
    await flush()
    act(() => setVisibility('visible'))
    await flush()
    expect(sync).toHaveBeenCalledTimes(1)

    vi.setSystemTime(Date.now() + SYNC_MIN_INTERVAL_MS)
    act(() => setVisibility('hidden'))
    await flush()
    expect(sync).toHaveBeenCalledTimes(1)
    act(() => setVisibility('visible'))
    await flush()
    expect(sync).toHaveBeenCalledTimes(2)
  })

  it('un fallo se reintenta en el siguiente disparo sin esperar los minutos mínimos', async () => {
    sync.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    render(<MealNeedsSync sync={sync} />)
    await flush()
    act(() => setVisibility('visible'))
    await flush()
    expect(sync).toHaveBeenCalledTimes(2)
  })

  it('un cambio durante una sincronización la repite al terminar, sin solaparlas', async () => {
    let finish: () => void = () => {}
    sync.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve({ data: null, error: null }) }))
    render(<MealNeedsSync sync={sync} />)
    await flush()
    act(() => markPlanChanged())
    await act(async () => {
      vi.advanceTimersByTime(SYNC_DEBOUNCE_MS)
    })
    expect(sync).toHaveBeenCalledTimes(1)
    await act(async () => {
      finish()
      await Promise.resolve()
    })
    await flush()
    expect(sync).toHaveBeenCalledTimes(2)
  })

  it('al cambiar de casa en mitad de una sincronización, la casa nueva se sincroniza sin esperar (C7)', async () => {
    sync.mockImplementationOnce(() => new Promise(() => {}))
    const { rerender } = render(<MealNeedsSync sync={sync} />)
    await flush()
    expect(sync).toHaveBeenCalledTimes(1)

    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h2' } })
    rerender(<MealNeedsSync sync={sync} />)
    await flush()

    expect(sync).toHaveBeenCalledTimes(2)
    expect(sync).toHaveBeenLastCalledWith('h2', expect.any(String))
  })

  it('al volver a la app tras la medianoche resincroniza aunque no hayan pasado los minutos mínimos (C7)', async () => {
    vi.setSystemTime(new Date(2026, 10, 16, 23, 58, 0))
    render(<MealNeedsSync sync={sync} />)
    await flush()
    expect(sync).toHaveBeenLastCalledWith('h1', '2026-11-16')

    vi.setSystemTime(new Date(2026, 10, 17, 0, 1, 0))
    act(() => setVisibility('visible'))
    await flush()

    expect(sync).toHaveBeenCalledTimes(2)
    expect(sync).toHaveBeenLastCalledWith('h1', '2026-11-17')
  })

  it('al desmontar deja de escuchar', async () => {
    const { unmount } = render(<MealNeedsSync sync={sync} />)
    await flush()
    unmount()
    act(() => markPlanChanged())
    await act(async () => {
      vi.advanceTimersByTime(SYNC_DEBOUNCE_MS)
    })
    expect(sync).toHaveBeenCalledTimes(1)
  })
})

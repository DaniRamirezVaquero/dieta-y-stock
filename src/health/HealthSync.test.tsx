import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HEALTH_STORAGE_KEY } from '@/lib/healthSync'
import { SYNC_MIN_INTERVAL_MS } from '@/notifications/MealNeedsSync'
import type { HealthPlatform } from '@/platform/health'
import { HealthSync } from './HealthSync'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn() }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const signedIn = { status: 'signedIn', membership: { householdId: 'h1' }, session: { user: { id: 'u1' } } }
const SUMMARY = { measurements: 1, activityDays: 2, at: '2026-11-14T09:00:00.000Z' }
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

function device(availability: 'web' | 'unavailable' | 'available'): HealthPlatform {
  return { availability: vi.fn(async () => availability) } as unknown as HealthPlatform
}

function connect(userId: string | null = 'u1') {
  localStorage.setItem(HEALTH_STORAGE_KEY, JSON.stringify({ userId, connected: true, last: null }))
}

describe('HealthSync', () => {
  const sync = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    sync.mockReset()
    sync.mockResolvedValue({ data: SUMMARY, error: null })
    mocks.useAuth.mockReturnValue(signedIn)
    localStorage.clear()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('en la web no sincroniza', async () => {
    connect()
    render(<HealthSync platform={device('web')} sync={sync} />)
    await flush()
    expect(sync).not.toHaveBeenCalled()
  })

  it('sin haber conectado no sincroniza', async () => {
    render(<HealthSync platform={device('available')} sync={sync} />)
    await flush()
    expect(sync).not.toHaveBeenCalled()
  })

  it('si lo conectó otra persona no sincroniza', async () => {
    connect('u2')
    render(<HealthSync platform={device('available')} sync={sync} />)
    await flush()
    expect(sync).not.toHaveBeenCalled()
  })

  it('sin sesión no hace nada', async () => {
    connect()
    mocks.useAuth.mockReturnValue({ status: 'signedOut' })
    render(<HealthSync platform={device('available')} sync={sync} />)
    await flush()
    expect(sync).not.toHaveBeenCalled()
  })

  it('conectado sincroniza al montar y guarda el resumen', async () => {
    connect()
    render(<HealthSync platform={device('available')} sync={sync} />)
    await flush()
    expect(sync).toHaveBeenCalledTimes(1)
    expect(JSON.parse(localStorage.getItem(HEALTH_STORAGE_KEY) as string)).toMatchObject({ userId: 'u1', connected: true, last: SUMMARY })
  })

  it('al volver a la app solo repite pasados 10 minutos', async () => {
    connect()
    render(<HealthSync platform={device('available')} sync={sync} />)
    await flush()
    setVisibility('visible')
    await flush()
    expect(sync).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(SYNC_MIN_INTERVAL_MS)
    setVisibility('hidden')
    await flush()
    expect(sync).toHaveBeenCalledTimes(1)
    setVisibility('visible')
    await flush()
    expect(sync).toHaveBeenCalledTimes(2)
  })

  it('no solapa ejecuciones y un fallo no guarda nada', async () => {
    connect()
    let resolve: (value: unknown) => void = () => {}
    sync.mockReturnValue(new Promise((done) => { resolve = done }))
    render(<HealthSync platform={device('available')} sync={sync} />)
    await flush()
    vi.advanceTimersByTime(SYNC_MIN_INTERVAL_MS)
    setVisibility('visible')
    await flush()
    expect(sync).toHaveBeenCalledTimes(1)
    resolve({ data: null, error: { message: 'x' } })
    await flush()
    expect(JSON.parse(localStorage.getItem(HEALTH_STORAGE_KEY) as string).last).toBeNull()
  })

  it('si se cierra la sesión (desmonta) a mitad, no escribe el estado', async () => {
    connect()
    let resolve: (value: unknown) => void = () => {}
    sync.mockReturnValue(new Promise((done) => { resolve = done }))
    const view = render(<HealthSync platform={device('available')} sync={sync} />)
    await flush()
    view.unmount()
    localStorage.clear()
    resolve({ data: SUMMARY, error: null })
    await flush()
    expect(localStorage.getItem(HEALTH_STORAGE_KEY)).toBeNull()
  })

  it('combina con el estado local: no pisa «connected» si lo cambió la pantalla Salud mientras tanto', async () => {
    connect()
    let resolve: (value: unknown) => void = () => {}
    sync.mockReturnValue(new Promise((done) => { resolve = done }))
    render(<HealthSync platform={device('available')} sync={sync} />)
    await flush()
    localStorage.setItem(HEALTH_STORAGE_KEY, JSON.stringify({ userId: 'u1', connected: false, last: null }))
    resolve({ data: SUMMARY, error: null })
    await flush()
    expect(JSON.parse(localStorage.getItem(HEALTH_STORAGE_KEY) as string)).toEqual({ userId: 'u1', connected: false, last: SUMMARY })
  })
})

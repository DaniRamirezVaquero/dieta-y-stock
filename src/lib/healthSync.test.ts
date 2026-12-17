import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: mocks.rpc } }))

import type { HealthMetric, HealthPlatform } from '@/platform/health'
import {
  HEALTH_NO_ACCESS,
  HEALTH_SAVE_FAILED,
  HEALTH_STORAGE_KEY,
  HEALTH_SYNC_FAILED,
  isConnectedFor,
  readHealthLocal,
  syncHealth,
  writeHealthLocal,
} from './healthSync'

const TODAY = '2026-11-14'
const NOW = new Date(2026, 10, 14, 10, 0)
const ok = <T>(data: T) => ({ data, error: null })

function platform(granted: HealthMetric[], overrides: Partial<HealthPlatform> = {}): HealthPlatform {
  return {
    availability: vi.fn(async () => 'available' as const),
    granted: vi.fn(async () => granted),
    requestAccess: vi.fn(async () => ok(granted)),
    readSamples: vi.fn(async (metric) =>
      ok(metric === 'weight' ? [{ value: 80, startDate: new Date(2026, 10, 10, 8).toISOString() }] : []),
    ),
    readDailyTotals: vi.fn(async () => ok([{ day: '2026-11-10', value: 400 }])),
    openSettings: vi.fn(async () => {}),
    showPrivacyPolicy: vi.fn(async () => {}),
    ...overrides,
  }
}

beforeEach(() => {
  mocks.rpc.mockReset()
  mocks.rpc.mockResolvedValue({ data: 1, error: null })
  localStorage.clear()
})

describe('syncHealth', () => {
  it('sin ningún permiso no sincroniza', async () => {
    const result = await syncHealth(platform([]), 'h1', TODAY, NOW)
    expect(result.error?.message).toBe(HEALTH_NO_ACCESS)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('con solo el peso concedido solo sube medidas', async () => {
    const device = platform(['weight'])
    const result = await syncHealth(device, 'h1', TODAY, NOW)
    expect(result.data).toMatchObject({ measurements: 1, activityDays: 0 })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc).toHaveBeenCalledWith('import_health_measurements', {
      hid: 'h1',
      rows: [{ measured_on: '2026-11-10', weight_kg: 80, body_fat_pct: null }],
    })
    expect(device.readDailyTotals).not.toHaveBeenCalled()
  })

  it('con todo concedido sube medidas y actividad', async () => {
    const result = await syncHealth(platform(['weight', 'bodyFat', 'steps', 'calories', 'totalCalories']), 'h1', TODAY, NOW)
    expect(result.data).toMatchObject({ measurements: 1, activityDays: 1, at: NOW.toISOString() })
    expect(mocks.rpc).toHaveBeenCalledWith('sync_daily_activity', {
      hid: 'h1',
      days: [{ day: '2026-11-10', active_kcal: 400, total_kcal: 400, steps: 400 }],
    })
  })

  it('con permiso de actividad llama siempre a sync_daily_activity, aunque sea con [] (purga los datos viejos)', async () => {
    const device = platform(['steps'], { readDailyTotals: vi.fn(async () => ok([])) })
    const result = await syncHealth(device, 'h1', TODAY, NOW)
    expect(result.data).toMatchObject({ measurements: 0 })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc).toHaveBeenCalledWith('sync_daily_activity', { hid: 'h1', days: [] })
  })

  it('sin permiso de actividad ni medidas no llama a ninguna RPC', async () => {
    const device = platform(['bodyFat'], { readSamples: vi.fn(async () => ok([])) })
    await syncHealth(device, 'h1', TODAY, NOW)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('si una métrica falla, las demás se suben y el resultado dice cuál falló', async () => {
    const device = platform(['weight', 'steps', 'calories', 'totalCalories'], {
      readDailyTotals: vi.fn(async (metric) =>
        metric === 'totalCalories' ? ({ data: null, error: { message: 'x' } } as never) : ok([{ day: '2026-11-10', value: 400 }]),
      ),
    })
    const result = await syncHealth(device, 'h1', TODAY, NOW)
    expect(result.data).toMatchObject({ measurements: 1, activityDays: 1, failed: ['totalCalories'] })
    expect(mocks.rpc).toHaveBeenCalledWith('import_health_measurements', expect.anything())
    expect(mocks.rpc).toHaveBeenCalledWith('sync_daily_activity', {
      hid: 'h1',
      days: [{ day: '2026-11-10', active_kcal: 400, total_kcal: null, steps: 400 }],
    })
  })

  it('una lectura que lanza no tumba las demás', async () => {
    const device = platform(['weight', 'steps'], {
      readDailyTotals: vi.fn(async () => {
        throw new Error('boom')
      }),
    })
    const result = await syncHealth(device, 'h1', TODAY, NOW)
    expect(result.data).toMatchObject({ measurements: 1, failed: ['steps'] })
  })

  it('dos sincronizaciones a la vez comparten la en curso', async () => {
    const device = platform(['weight'])
    const [a, b] = await Promise.all([syncHealth(device, 'h1', TODAY, NOW), syncHealth(device, 'h1', TODAY, NOW)])
    expect(a).toBe(b)
    expect(device.granted).toHaveBeenCalledTimes(1)
    await syncHealth(device, 'h1', TODAY, NOW)
    expect(device.granted).toHaveBeenCalledTimes(2)
  })

  it('si fallan todas las lecturas devuelve el error de sincronización', async () => {
    const device = platform(['weight'], { readSamples: vi.fn(async () => ({ data: null, error: new Error('x') as never })) })
    expect((await syncHealth(device, 'h1', TODAY, NOW)).error?.message).toBe(HEALTH_SYNC_FAILED)
  })

  it('si una RPC falla devuelve el error de guardado', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    expect((await syncHealth(platform(['weight']), 'h1', TODAY, NOW)).error?.message).toBe(HEALTH_SAVE_FAILED)
    expect((await syncHealth(platform(['steps']), 'h1', TODAY, NOW)).error?.message).toBe(HEALTH_SAVE_FAILED)
  })
})

describe('estado local', () => {
  const SUMMARY = { measurements: 2, activityDays: 7, at: '2026-11-14T09:41:00.000Z' }

  it('por defecto no está conectado', () => {
    expect(readHealthLocal()).toEqual({ userId: null, connected: false, last: null })
  })

  it('guarda y lee el estado', () => {
    writeHealthLocal({ userId: 'u1', connected: true, last: SUMMARY })
    expect(readHealthLocal()).toEqual({ userId: 'u1', connected: true, last: SUMMARY })
  })

  it('un JSON roto o de otro tipo se trata como desconectado', () => {
    localStorage.setItem(HEALTH_STORAGE_KEY, '{no')
    expect(readHealthLocal().connected).toBe(false)
    localStorage.setItem(HEALTH_STORAGE_KEY, '5')
    expect(readHealthLocal().connected).toBe(false)
  })

  it('si el almacenamiento falla no lanza', () => {
    const broken = {
      getItem: () => {
        throw new Error('bloqueado')
      },
      setItem: () => {
        throw new Error('lleno')
      },
    }
    vi.stubGlobal('localStorage', broken)
    expect(() => writeHealthLocal({ userId: 'u1', connected: true, last: null })).not.toThrow()
    expect(readHealthLocal().connected).toBe(false)
    vi.unstubAllGlobals()
  })

  it('solo cuenta como conectado para quien lo conectó', () => {
    const local = { userId: 'u1', connected: true, last: null }
    expect(isConnectedFor(local, 'u1')).toBe(true)
    expect(isConnectedFor(local, 'u2')).toBe(false)
  })
})

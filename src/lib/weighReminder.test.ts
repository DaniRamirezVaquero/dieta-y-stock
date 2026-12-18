import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_NOTIFICATION_SETTINGS } from '@/lib/notifications'
import { hasWeighInOn, isWeekendDay, syncHealthForWeigh, weighTimeOn } from '@/lib/weighReminder'
import type { HealthPlatform } from '@/platform/health'

const { connected } = vi.hoisted(() => ({ connected: vi.fn() }))
vi.mock('@/lib/healthSync', () => ({
  isConnectedFor: (...args: unknown[]) => connected(...args),
  readHealthLocal: () => ({}),
  syncHealth: vi.fn(),
}))
vi.mock('@/platform/health', () => ({ healthPlatform: () => ({ availability: async () => 'unavailable' }) }))

const fakePlatform = (availability: 'available' | 'unavailable') => ({ availability: async () => availability }) as unknown as HealthPlatform

describe('hora del recordatorio de pesarse', () => {
  it('7:00 los laborables y 8:30 los fines de semana por defecto', () => {
    expect(weighTimeOn(DEFAULT_NOTIFICATION_SETTINGS, '2026-12-18')).toBe('07:00') // viernes
    expect(weighTimeOn(DEFAULT_NOTIFICATION_SETTINGS, '2026-12-19')).toBe('08:30') // sábado
    expect(weighTimeOn(DEFAULT_NOTIFICATION_SETTINGS, '2026-12-20')).toBe('08:30') // domingo
    expect(weighTimeOn(DEFAULT_NOTIFICATION_SETTINGS, '2026-12-21')).toBe('07:00') // lunes
  })

  it('usa las horas editadas', () => {
    expect(weighTimeOn({ weighWeekdayTime: '06:15', weighWeekendTime: '10:00' }, '2026-12-22')).toBe('06:15')
    expect(weighTimeOn({ weighWeekdayTime: '06:15', weighWeekendTime: '10:00' }, '2026-12-27')).toBe('10:00')
  })

  it('solo sábado y domingo son fin de semana', () => {
    expect(['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'].map(isWeekendDay)).toEqual([false, true, true, false])
  })
})

describe('hasWeighInOn', () => {
  it('mira si hay un pesaje de ese día', () => {
    expect(hasWeighInOn([{ measuredOn: '2026-12-17' }], '2026-12-18')).toBe(false)
    expect(hasWeighInOn([{ measuredOn: '2026-12-17' }, { measuredOn: '2026-12-18' }], '2026-12-18')).toBe(true)
  })
})

describe('syncHealthForWeigh', () => {
  it('sincroniza Health Connect si está conectado y disponible', async () => {
    connected.mockReturnValue(true)
    const sync = vi.fn().mockResolvedValue({ data: null, error: null })
    await syncHealthForWeigh('h1', 'u1', '2026-12-18', { platform: fakePlatform('available'), sync })
    expect(sync).toHaveBeenCalledOnce()
  })

  it('no hace nada sin Health Connect conectado o disponible', async () => {
    const sync = vi.fn()
    connected.mockReturnValue(false)
    await syncHealthForWeigh('h1', 'u1', '2026-12-18', { platform: fakePlatform('available'), sync })
    connected.mockReturnValue(true)
    await syncHealthForWeigh('h1', 'u1', '2026-12-18', { platform: fakePlatform('unavailable'), sync })
    expect(sync).not.toHaveBeenCalled()
  })

  it('un fallo o una espera larga no bloquean', async () => {
    connected.mockReturnValue(true)
    await expect(syncHealthForWeigh('h1', 'u1', 'x', { platform: fakePlatform('available'), sync: vi.fn().mockRejectedValue(new Error('x')) })).resolves.toBeUndefined()
    const never = vi.fn(() => new Promise(() => {}))
    await expect(syncHealthForWeigh('h1', 'u1', 'x', { platform: fakePlatform('available'), sync: never as never, timeoutMs: 5 })).resolves.toBeUndefined()
  })
})

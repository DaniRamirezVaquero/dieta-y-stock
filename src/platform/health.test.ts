import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  isNative: vi.fn(),
  isAvailable: vi.fn(),
  checkAuthorization: vi.fn(),
  requestAuthorization: vi.fn(),
  readSamples: vi.fn(),
  queryAggregated: vi.fn(),
  openHealthConnectSettings: vi.fn(),
  showPrivacyPolicy: vi.fn(),
}))
vi.mock('@/platform/native', () => ({ isNativeApp: mocks.isNative }))
vi.mock('@capgo/capacitor-health', () => ({
  Health: {
    isAvailable: mocks.isAvailable,
    checkAuthorization: mocks.checkAuthorization,
    requestAuthorization: mocks.requestAuthorization,
    readSamples: mocks.readSamples,
    queryAggregated: mocks.queryAggregated,
    openHealthConnectSettings: mocks.openHealthConnectSettings,
    showPrivacyPolicy: mocks.showPrivacyPolicy,
    // Como el proxy de Capacitor: `then` también es un "método" que nunca responde. Si el código devolviera el plugin
    // suelto de una promesa, los tests se quedarían colgados.
    then: () => {},
  },
}))

import {
  HEALTH_METRICS,
  HEALTH_READ_FAILED,
  HEALTH_REQUEST_FAILED,
  healthPlatform,
  nativeHealth,
  STATUS_TIMEOUT_MS,
  webHealth,
} from './health'

const RANGE = { start: '2026-10-15T00:00:00.000Z', end: '2026-11-14T10:00:00.000Z' }

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
})

describe('healthPlatform', () => {
  it('elige la implementación según el entorno', () => {
    mocks.isNative.mockReturnValue(true)
    expect(healthPlatform()).toBe(nativeHealth)
    mocks.isNative.mockReturnValue(false)
    expect(healthPlatform()).toBe(webHealth)
  })
})

describe('webHealth', () => {
  it('no está disponible y no lee nada', async () => {
    expect(await webHealth.availability()).toBe('web')
    expect(await webHealth.granted()).toEqual([])
    expect((await webHealth.requestAccess()).error?.message).toBe(HEALTH_REQUEST_FAILED)
    expect((await webHealth.readSamples('weight', RANGE)).error?.message).toBe(HEALTH_READ_FAILED)
    expect((await webHealth.readDailyTotals('steps', RANGE)).error?.message).toBe(HEALTH_READ_FAILED)
    await expect(webHealth.openSettings()).resolves.toBeUndefined()
    await expect(webHealth.showPrivacyPolicy()).resolves.toBeUndefined()
  })
})

describe('nativeHealth.availability', () => {
  it('distingue disponible de no disponible', async () => {
    mocks.isAvailable.mockResolvedValueOnce({ available: true })
    expect(await nativeHealth.availability()).toBe('available')
    mocks.isAvailable.mockResolvedValueOnce({ available: false })
    expect(await nativeHealth.availability()).toBe('unavailable')
  })

  it('si el plugin falla, no disponible', async () => {
    mocks.isAvailable.mockRejectedValue(new Error('x'))
    expect(await nativeHealth.availability()).toBe('unavailable')
  })
})

describe('nativeHealth.granted / requestAccess', () => {
  it('pide solo lectura y devuelve las métricas concedidas (permisos parciales)', async () => {
    mocks.checkAuthorization.mockResolvedValue({ readAuthorized: ['weight', 'steps', 'heartRate'] })
    expect(await nativeHealth.granted()).toEqual(['weight', 'steps'])
    expect(mocks.checkAuthorization).toHaveBeenCalledWith({ read: HEALTH_METRICS, write: [] })
  })

  it('granted devuelve [] si falla', async () => {
    mocks.checkAuthorization.mockRejectedValue(new Error('x'))
    expect(await nativeHealth.granted()).toEqual([])
  })

  it('si el plugin no responde, availability y granted no se quedan colgadas', async () => {
    vi.useFakeTimers()
    try {
      mocks.isAvailable.mockReturnValue(new Promise(() => {}))
      mocks.checkAuthorization.mockReturnValue(new Promise(() => {}))
      const availability = nativeHealth.availability()
      const granted = nativeHealth.granted()
      await vi.advanceTimersByTimeAsync(STATUS_TIMEOUT_MS)
      expect(await availability).toBe('unavailable')
      expect(await granted).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('requestAccess devuelve lo concedido o el error', async () => {
    mocks.requestAuthorization.mockResolvedValueOnce({ readAuthorized: ['weight'] })
    expect((await nativeHealth.requestAccess()).data).toEqual(['weight'])
    expect(mocks.requestAuthorization).toHaveBeenCalledWith({ read: HEALTH_METRICS, write: [] })
    mocks.requestAuthorization.mockRejectedValueOnce(new Error('x'))
    expect((await nativeHealth.requestAccess()).error?.message).toBe(HEALTH_REQUEST_FAILED)
  })
})

describe('nativeHealth lecturas', () => {
  it('readSamples devuelve valor y fecha', async () => {
    mocks.readSamples.mockResolvedValue({ samples: [{ value: 80, startDate: '2026-11-10T08:00:00Z', unit: 'kilogram' }] })
    const result = await nativeHealth.readSamples('weight', RANGE)
    expect(result.data).toEqual([{ value: 80, startDate: '2026-11-10T08:00:00Z' }])
    expect(mocks.readSamples).toHaveBeenCalledWith(expect.objectContaining({ dataType: 'weight', ascending: true }))
  })

  it('readSamples falla con mensaje propio', async () => {
    mocks.readSamples.mockRejectedValue(new Error('x'))
    expect((await nativeHealth.readSamples('bodyFat', RANGE)).error?.message).toBe(HEALTH_READ_FAILED)
  })

  const local = (y: number, m: number, d: number) => new Date(y, m - 1, d).toISOString()
  const windowOf = (from: [number, number, number], to: [number, number, number], hour = 10) => ({
    start: local(...from),
    end: new Date(to[0], to[1] - 1, to[2], hour).toISOString(),
  })

  it('readDailyTotals pide una agregación por día local completo, de medianoche a medianoche', async () => {
    mocks.queryAggregated.mockImplementation(async ({ startDate }: { startDate: string }) => ({
      samples: [{ startDate, value: 420 }],
    }))
    const result = await nativeHealth.readDailyTotals('calories', windowOf([2026, 11, 10], [2026, 11, 13]))
    expect(result.data).toEqual([
      { day: '2026-11-10', value: 420 },
      { day: '2026-11-11', value: 420 },
      { day: '2026-11-12', value: 420 },
    ])
    expect(mocks.queryAggregated).toHaveBeenCalledTimes(3)
    expect(mocks.queryAggregated).toHaveBeenNthCalledWith(1, {
      dataType: 'calories',
      startDate: local(2026, 11, 10),
      endDate: local(2026, 11, 11),
      bucket: 'day',
      aggregation: 'sum',
    })
  })

  it('con la ventana que cruza el cambio de hora del 25-10 cada día es de medianoche a medianoche y sin día parcial', async () => {
    mocks.queryAggregated.mockImplementation(async ({ startDate }: { startDate: string }) => ({
      samples: [{ startDate, value: 100 }],
    }))
    const result = await nativeHealth.readDailyTotals('steps', windowOf([2026, 10, 23], [2026, 10, 27]))
    expect(result.data?.map((total) => total.day)).toEqual(['2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26'])
    const calls = mocks.queryAggregated.mock.calls.map(([args]) => args as { startDate: string; endDate: string })
    expect(calls.map((call) => call.startDate)).toEqual([
      local(2026, 10, 23),
      local(2026, 10, 24),
      local(2026, 10, 25),
      local(2026, 10, 26),
    ])
    for (const [index, call] of calls.entries()) expect(call.endDate).toBe(calls[index + 1]?.startDate ?? local(2026, 10, 27))
  })

  it('suma los tramos de un día de 25 h y salta los días sin datos', async () => {
    mocks.queryAggregated
      .mockResolvedValueOnce({ samples: [{ startDate: 'a', value: 300 }, { startDate: 'b', value: 20 }] })
      .mockResolvedValueOnce({ samples: [] })
    const result = await nativeHealth.readDailyTotals('steps', windowOf([2026, 11, 10], [2026, 11, 12]))
    expect(result.data).toEqual([{ day: '2026-11-10', value: 320 }])
  })

  it('totalCalories no usa queryAggregated: pagina readSamples y suma por día local', async () => {
    const sample = (day: number, minute: number, value: number) => ({
      startDate: new Date(2026, 10, day, 1, minute).toISOString(),
      endDate: new Date(2026, 10, day, 1, minute + 1).toISOString(),
      value,
    })
    // Página llena (500 muestras distintas del día 10): obliga a pedir la siguiente desde el fin de la última.
    const first = Array.from({ length: 500 }, (_, i) => ({
      startDate: new Date(2026, 10, 10, 0, 0, i).toISOString(),
      endDate: new Date(2026, 10, 10, 0, 0, i + 1).toISOString(),
      value: 1,
    }))
    mocks.readSamples
      .mockResolvedValueOnce({ samples: first })
      .mockResolvedValueOnce({ samples: [sample(11, 9, 7)] })
    const result = await nativeHealth.readDailyTotals('totalCalories', windowOf([2026, 11, 10], [2026, 11, 14]))
    expect(mocks.queryAggregated).not.toHaveBeenCalled()
    expect(mocks.readSamples).toHaveBeenCalledTimes(2)
    expect(mocks.readSamples.mock.calls[0][0]).toMatchObject({ dataType: 'totalCalories', ascending: true, limit: 500 })
    expect(mocks.readSamples.mock.calls[1][0].startDate).toBe(first[499].endDate)
    expect(result.data).toEqual([
      { day: '2026-11-10', value: 500 },
      { day: '2026-11-11', value: 7 },
    ])
  })

  it('readDailyTotals falla con mensaje propio', async () => {
    mocks.queryAggregated.mockRejectedValue(new Error('x'))
    expect((await nativeHealth.readDailyTotals('steps', windowOf([2026, 11, 10], [2026, 11, 12]))).error?.message).toBe(
      HEALTH_READ_FAILED,
    )
    mocks.readSamples.mockRejectedValue(new Error('x'))
    expect((await nativeHealth.readDailyTotals('totalCalories', RANGE)).error?.message).toBe(HEALTH_READ_FAILED)
  })
})

describe('nativeHealth ajustes y política', () => {
  it('abre los ajustes y la política sin lanzar nunca', async () => {
    await nativeHealth.openSettings()
    await nativeHealth.showPrivacyPolicy()
    expect(mocks.openHealthConnectSettings).toHaveBeenCalled()
    expect(mocks.showPrivacyPolicy).toHaveBeenCalled()
    mocks.openHealthConnectSettings.mockRejectedValue(new Error('x'))
    mocks.showPrivacyPolicy.mockRejectedValue(new Error('x'))
    await expect(nativeHealth.openSettings()).resolves.toBeUndefined()
    await expect(nativeHealth.showPrivacyPolicy()).resolves.toBeUndefined()
  })
})

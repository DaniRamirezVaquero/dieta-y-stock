import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))

import {
  DEFAULT_NOTIFICATION_SETTINGS,
  deletePushSubscription,
  fetchNotificationSettings,
  hasNativeDevice,
  INVALID_LEAD,
  INVALID_TIME,
  isEndpointRegistered,
  refreshNativeToken,
  type NativeTokenDeps,
  releaseThisDevice,
  saveNotificationSettings,
  savePushSubscription,
  validateNotificationSettings,
} from './notifications'

type Chain = Record<string, ReturnType<typeof vi.fn>>

function chain(result: unknown): Chain {
  const c: Chain = {}
  for (const method of ['select', 'eq', 'maybeSingle', 'upsert', 'delete']) c[method] = vi.fn(() => c)
  Object.assign(c, { then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) })
  return c
}

const bad = { data: null, error: { message: 'boom' } }

beforeEach(() => {
  from.mockReset()
  rpc.mockReset()
})

describe('fetchNotificationSettings', () => {
  it('mapea la fila y recorta la hora a HH:MM', async () => {
    from.mockReturnValue(
      chain({
        data: {
          thaw_enabled: false,
          thaw_time: '20:30:00',
          cooking_enabled: true,
          cooking_lead_min: 45,
          missing_enabled: false,
          missing_time: '18:15:00',
          missing_morning_time: '08:30:00',
          auto_confirm_enabled: false,
          shake_enabled: false,
        },
        error: null,
      }),
    )
    const { data } = await fetchNotificationSettings('h1', 'u1')
    expect(from).toHaveBeenCalledWith('notification_settings')
    expect(data).toEqual({
      thawEnabled: false,
      thawTime: '20:30',
      thawOutEnabled: true,
      progressReviewEnabled: true,
      cookingEnabled: true,
      cookingLeadMin: 45,
      missingEnabled: false,
      missingTime: '18:15',
      missingMorningTime: '08:30',
      autoConfirmEnabled: false,
      shakeEnabled: false,
      // La fila no trae las columnas de pesarse (sin la migración): apagado y con las horas por defecto.
      weighEnabled: false,
      weighWeekdayTime: '07:00',
      weighWeekendTime: '08:30',
    })
  })

  it('lee el recordatorio de pesarse con sus horas', async () => {
    from.mockReturnValue(
      chain({
        data: {
          thaw_enabled: true, thaw_time: '21:00:00', cooking_enabled: true, cooking_lead_min: 30, missing_enabled: true,
          missing_time: '19:00:00', missing_morning_time: '10:00:00', auto_confirm_enabled: true, shake_enabled: true,
          weigh_enabled: true, weigh_weekday_time: '06:45:00', weigh_weekend_time: '09:15:00',
        },
        error: null,
      }),
    )
    expect((await fetchNotificationSettings('h1', 'u1')).data).toMatchObject({ weighEnabled: true, weighWeekdayTime: '06:45', weighWeekendTime: '09:15' })
  })

  it('si la base aún no tiene las columnas de pesarse, lee las de siempre', async () => {
    const row = { thaw_enabled: true, thaw_time: '21:00:00', cooking_enabled: true, cooking_lead_min: 30, missing_enabled: true,
      missing_time: '19:00:00', missing_morning_time: '10:00:00', auto_confirm_enabled: true, shake_enabled: true }
    from.mockReturnValueOnce(chain(bad)).mockReturnValueOnce(chain({ data: row, error: null }))
    const { data } = await fetchNotificationSettings('h1', 'u1')
    expect(from).toHaveBeenCalledTimes(2)
    expect(data?.weighEnabled).toBe(false)
  })

  it('sin fila devuelve los valores por defecto', async () => {
    from.mockReturnValue(chain({ data: null, error: null }))
    expect((await fetchNotificationSettings('h1', 'u1')).data).toEqual(DEFAULT_NOTIFICATION_SETTINGS)
  })

  it('un error de la base es un fallo de carga', async () => {
    from.mockReturnValue(chain(bad))
    expect((await fetchNotificationSettings('h1', 'u1')).error?.message).toContain('cargar')
  })
})

describe('validateNotificationSettings', () => {
  it('el recordatorio de pesarse viene DESACTIVADO por defecto, a las 7:00 y las 8:30', () => {
    expect(DEFAULT_NOTIFICATION_SETTINGS).toMatchObject({ weighEnabled: false, weighWeekdayTime: '07:00', weighWeekendTime: '08:30' })
  })

  it.each(['weighWeekdayTime', 'weighWeekendTime'] as const)('rechaza una hora de %s mal escrita', (field) => {
    const result = validateNotificationSettings({ ...DEFAULT_NOTIFICATION_SETTINGS, [field]: '7:00' })
    expect(result.error).toEqual({ message: INVALID_TIME, field })
  })

  it('acepta los valores por defecto', () => {
    expect(validateNotificationSettings(DEFAULT_NOTIFICATION_SETTINGS).error).toBeNull()
  })

  it('rechaza una hora mal escrita', () => {
    const result = validateNotificationSettings({ ...DEFAULT_NOTIFICATION_SETTINGS, thawTime: '25:00' })
    expect(result.error).toEqual({ message: INVALID_TIME, field: 'thawTime' })
  })

  it('por defecto avisa de lo que falta a las 19:00', () => {
    expect(DEFAULT_NOTIFICATION_SETTINGS).toMatchObject({ missingEnabled: true, missingTime: '19:00' })
  })

  it('rechaza una hora de «Falta para mañana» mal escrita', () => {
    const result = validateNotificationSettings({ ...DEFAULT_NOTIFICATION_SETTINGS, missingTime: '' })
    expect(result.error).toEqual({ message: INVALID_TIME, field: 'missingTime' })
  })

  it('los avisos de comida apuntada sola y del batido vienen activados', () => {
    expect(DEFAULT_NOTIFICATION_SETTINGS).toMatchObject({ autoConfirmEnabled: true, shakeEnabled: true })
  })

  it('por defecto lo recuerda a las 10:00', () => {
    expect(DEFAULT_NOTIFICATION_SETTINGS.missingMorningTime).toBe('10:00')
  })

  it('rechaza una hora del recordatorio mal escrita', () => {
    const result = validateNotificationSettings({ ...DEFAULT_NOTIFICATION_SETTINGS, missingMorningTime: '24:00' })
    expect(result.error).toEqual({ message: INVALID_TIME, field: 'missingMorningTime' })
  })

  it.each([-1, 181, 2.5, Number.NaN])('rechaza %s minutos', (minutes) => {
    const result = validateNotificationSettings({ ...DEFAULT_NOTIFICATION_SETTINGS, cookingLeadMin: minutes })
    expect(result.error).toEqual({ message: INVALID_LEAD, field: 'cookingLeadMin' })
  })
})

describe('saveNotificationSettings', () => {
  const settings = {
    thawEnabled: false,
    thawTime: '20:30',
    thawOutEnabled: true,
    progressReviewEnabled: true,
    cookingEnabled: true,
    cookingLeadMin: 15,
    missingEnabled: true,
    missingTime: '18:15',
    missingMorningTime: '08:30',
    autoConfirmEnabled: false,
    shakeEnabled: true,
    weighEnabled: true,
    weighWeekdayTime: '06:30',
    weighWeekendTime: '09:00',
  }

  it('guarda por RPC en snake_case', async () => {
    rpc.mockResolvedValue({ error: null })
    const result = await saveNotificationSettings('h1', settings)
    expect(result.data).toEqual(settings)
    expect(rpc).toHaveBeenCalledWith('save_notification_settings', {
      hid: 'h1',
      settings: {
        thaw_enabled: false,
        thaw_time: '20:30',
        thaw_out_enabled: true,
        progress_review_enabled: true,
        cooking_enabled: true,
        cooking_lead_min: 15,
        missing_enabled: true,
        missing_time: '18:15',
        missing_morning_time: '08:30',
        auto_confirm_enabled: false,
        shake_enabled: true,
        weigh_enabled: true,
        weigh_weekday_time: '06:30',
        weigh_weekend_time: '09:00',
      },
    })
  })

  it('no llama a la base si no es válido', async () => {
    const result = await saveNotificationSettings('h1', { ...settings, cookingLeadMin: 500 })
    expect(result.error?.message).toBe(INVALID_LEAD)
    expect(from).not.toHaveBeenCalled()
  })

  it('un error de la base es un fallo de guardado', async () => {
    rpc.mockResolvedValue({ error: { message: 'boom' } })
    expect((await saveNotificationSettings('h1', settings)).error?.message).toContain('guardar')
  })
})

describe('suscripciones push', () => {
  const keys = { channel: 'web' as const, endpoint: 'https://push.example.test/a', p256dh: 'p', auth: 'a' }

  it('guarda por RPC', async () => {
    rpc.mockResolvedValue({ data: 'id', error: null })
    expect((await savePushSubscription('h1', keys)).error).toBeNull()
    expect(rpc).toHaveBeenCalledWith('save_push_subscription', { hid: 'h1', sub: keys })
  })

  it('un fallo de la RPC es un error de guardado', async () => {
    rpc.mockResolvedValue(bad)
    expect((await savePushSubscription('h1', keys)).error?.message).toContain('guardar')
  })

  it('borra por endpoint', async () => {
    const c = chain({ error: null })
    from.mockReturnValue(c)
    expect((await deletePushSubscription(keys.endpoint)).error).toBeNull()
    expect(from).toHaveBeenCalledWith('push_subscriptions')
    expect(c.eq).toHaveBeenCalledWith('endpoint', keys.endpoint)
  })

  it('un fallo al borrar es un error', async () => {
    from.mockReturnValue(chain({ error: { message: 'boom' } }))
    expect((await deletePushSubscription(keys.endpoint)).error).not.toBeNull()
  })
})

describe('isEndpointRegistered', () => {
  it('es true si la fila del endpoint es de la persona conectada (la RLS oculta las ajenas)', async () => {
    const c = chain({ data: { id: 's1' }, error: null })
    from.mockReturnValue(c)
    expect((await isEndpointRegistered('https://push.test/a')).data).toBe(true)
    expect(from).toHaveBeenCalledWith('push_subscriptions')
    expect(c.eq).toHaveBeenCalledWith('endpoint', 'https://push.test/a')
  })

  it('es false si no hay fila y falla si la consulta falla', async () => {
    from.mockReturnValue(chain({ data: null, error: null }))
    expect((await isEndpointRegistered('x')).data).toBe(false)
    from.mockReturnValue(chain(bad))
    expect((await isEndpointRegistered('x')).error).not.toBeNull()
  })
})

describe('releaseThisDevice', () => {
  const platform = (endpoint: string | null) => ({
    state: vi.fn(),
    subscribe: vi.fn(),
    endpoint: vi.fn(async () => endpoint),
    unsubscribe: vi.fn(async () => ({ data: endpoint, error: null })),
  })

  it('borra la fila del endpoint y después da de baja el navegador', async () => {
    const c = chain({ error: null })
    from.mockReturnValue(c)
    const p = platform('https://push.test/a')
    await releaseThisDevice(p)
    expect(c.eq).toHaveBeenCalledWith('endpoint', 'https://push.test/a')
    expect(p.unsubscribe).toHaveBeenCalled()
  })

  it('sin suscripción no toca nada', async () => {
    const p = platform(null)
    await releaseThisDevice(p)
    expect(from).not.toHaveBeenCalled()
    expect(p.unsubscribe).not.toHaveBeenCalled()
  })

  it('nunca lanza: si falla el navegador o la base, termina igualmente', async () => {
    from.mockReturnValue(chain(bad))
    const p = platform('https://push.test/a')
    p.unsubscribe.mockRejectedValue(new Error('boom'))
    await expect(releaseThisDevice(p)).resolves.toBeUndefined()
    p.endpoint.mockRejectedValue(new Error('boom'))
    await expect(releaseThisDevice(p)).resolves.toBeUndefined()
  })
})

describe('hasNativeDevice', () => {
  it('es true si hay una fila fcm propia, false si no, y falla si la consulta falla', async () => {
    const c = chain({ data: [{ id: 's1' }], error: null })
    c.limit = vi.fn(() => c)
    from.mockReturnValue(c)
    expect((await hasNativeDevice('h1')).data).toBe(true)
    expect(c.eq).toHaveBeenCalledWith('channel', 'fcm')
    expect(c.eq).toHaveBeenCalledWith('household_id', 'h1')
    const empty = chain({ data: [], error: null })
    empty.limit = vi.fn(() => empty)
    from.mockReturnValue(empty)
    expect((await hasNativeDevice('h1')).data).toBe(false)
    const failing = chain(bad)
    failing.limit = vi.fn(() => failing)
    from.mockReturnValue(failing)
    expect((await hasNativeDevice('h1')).error).not.toBeNull()
  })
})

describe('refreshNativeToken', () => {
  const deps = (overrides: Partial<NativeTokenDeps> = {}) => {
    const calls: string[] = []
    const value: NativeTokenDeps = {
      stored: () => 'old-token',
      fresh: async () => 'new-token',
      store: (token) => void calls.push(`store:${token}`),
      isRegistered: async () => ({ data: true, error: null }),
      save: async (_h, registration) => {
        calls.push(`save:${registration.endpoint}`)
        return { data: null, error: null }
      },
      remove: async (endpoint) => {
        calls.push(`remove:${endpoint}`)
        return { data: null, error: null }
      },
      ...overrides,
    }
    return { value, calls }
  }

  it('con el mismo token no escribe nada', async () => {
    const { value, calls } = deps({ fresh: async () => 'old-token' })
    await refreshNativeToken('h1', value)
    expect(calls).toEqual([])
  })

  it('con un token nuevo lo sube, borra el viejo y lo guarda en local', async () => {
    const { value, calls } = deps()
    await refreshNativeToken('h1', value)
    expect(calls).toEqual(['save:new-token', 'remove:old-token', 'store:new-token'])
  })

  it('si no se puede guardar, no borra el viejo ni toca el local', async () => {
    const { value, calls } = deps({ save: async () => ({ data: null, error: { message: 'x' } as never }) })
    await refreshNativeToken('h1', value)
    expect(calls).toEqual([])
  })

  it('sin token guardado, con token de otra cuenta, o sin token nuevo no hace nada', async () => {
    for (const override of [
      { stored: () => null },
      { isRegistered: async () => ({ data: false, error: null }) },
      { isRegistered: async () => ({ data: null, error: { message: 'x' } as never }) },
      { fresh: async () => null },
    ] as Partial<NativeTokenDeps>[]) {
      const { value, calls } = deps(override)
      await refreshNativeToken('h1', value)
      expect(calls).toEqual([])
    }
  })

  it('nunca lanza', async () => {
    const { value } = deps({
      fresh: async () => {
        throw new Error('boom')
      },
    })
    await expect(refreshNativeToken('h1', value)).resolves.toBeUndefined()
  })
})
